use anchor_lang::prelude::*;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::{self, Mint, TokenAccount, TransferChecked};

mod contexts;
mod contexts_v2;
mod hybrid;
mod pool;
mod state;

pub use contexts::*;
pub use contexts_v2::*;
pub use hybrid::*;
pub use pool::*;
pub use state::*;

declare_id!("Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM");

#[program]
pub mod lock_in {
    use super::*;

    pub fn initialize_cohort(ctx: Context<InitializeCohort>, config: CohortConfig) -> Result<()> {
        require_eq!(
            ctx.accounts.mint.decimals,
            6,
            LockInError::WrongMintDecimals
        );
        require!(
            config.principal > 0
                && config.slash_bps <= 10_000
                && config.enrollment_cap > 0
                && config
                    .principal
                    .checked_mul(u64::from(config.enrollment_cap))
                    .is_some()
                && config.enrollment_opens_at < config.enrollment_closes_at
                && config.enrollment_closes_at <= config.course_deadline_at
                && config.review_seconds > 0
                && config.appeal_seconds > 0
                && config.appeal_review_seconds > 0
                && config
                    .course_deadline_at
                    .checked_add(config.review_seconds)
                    .and_then(|due| due.checked_add(config.appeal_seconds))
                    .and_then(|due| due.checked_add(config.appeal_review_seconds))
                    .is_some()
                && !config.rubric_version.is_empty()
                && config.rubric_version.len() <= 64
                && config.slash_destination != Pubkey::default()
                && config.verifier != Pubkey::default()
                && config.appeal_reviewer != Pubkey::default()
                && config.verifier != config.appeal_reviewer,
            LockInError::InvalidPolicy
        );
        ctx.accounts.policy.set_inner(CohortPolicy {
            operator: ctx.accounts.operator.key(),
            mint: ctx.accounts.mint.key(),
            token_program: token::ID,
            config,
        });
        ctx.accounts.enrollment.set_inner(CohortEnrollment {
            count: 0,
            paused: false,
        });
        Ok(())
    }

    pub fn grant_permit(ctx: Context<GrantPermit>, learner: Pubkey) -> Result<()> {
        ctx.accounts.permit.set_inner(EnrollmentPermit {
            policy: ctx.accounts.policy.key(),
            learner,
        });
        Ok(())
    }

    pub fn open_commitment(ctx: Context<OpenCommitment>) -> Result<()> {
        let accounts = ctx.accounts;
        let config = &accounts.policy.config;
        let now = Clock::get()?.unix_timestamp;
        require!(
            !accounts.enrollment.paused
                && now >= config.enrollment_opens_at
                && now < config.enrollment_closes_at,
            LockInError::EnrollmentClosed
        );
        require!(
            accounts.enrollment.count < config.enrollment_cap,
            LockInError::EnrollmentCapReached
        );
        let review_due_at = config
            .course_deadline_at
            .checked_add(config.review_seconds)
            .ok_or(LockInError::InvalidPolicy)?;

        token::transfer_checked(
            CpiContext::new(
                accounts.token_program.key(),
                TransferChecked {
                    from: accounts.learner_token.to_account_info(),
                    mint: accounts.mint.to_account_info(),
                    to: accounts.vault.to_account_info(),
                    authority: accounts.learner.to_account_info(),
                },
            ),
            config.principal,
            accounts.mint.decimals,
        )?;
        accounts.commitment.set_inner(Commitment {
            policy: accounts.policy.key(),
            learner: accounts.learner.key(),
            principal: config.principal,
            state: CommitmentState::Active,
            outcome: None,
            funds: None,
            locked_at: now,
            cutoff_at: config.course_deadline_at,
            review_due_at,
            finalized_at: None,
            settled_at: None,
            withdrawn_at: None,
            appeal_closes_at: None,
            appeal_review_due_at: None,
        });
        accounts.enrollment.count += 1;
        Ok(())
    }

    pub fn record_pass(ctx: Context<RecordPass>, submission_received_at: i64) -> Result<()> {
        ctx.accounts
            .commitment
            .record_pass(submission_received_at, Clock::get()?.unix_timestamp)
    }

    pub fn request_withdrawal(ctx: Context<LearnerAction>) -> Result<()> {
        ctx.accounts.commitment.withdraw(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.review_seconds,
        )
    }

    pub fn record_provisional_fail(ctx: Context<RecordPass>) -> Result<()> {
        ctx.accounts.commitment.provisional_fail(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.appeal_seconds,
        )
    }

    pub fn appeal(ctx: Context<LearnerAction>) -> Result<()> {
        ctx.accounts.commitment.appeal(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.appeal_review_seconds,
        )
    }

    pub fn finalize_unappealed_fail(ctx: Context<CommitmentAction>) -> Result<()> {
        ctx.accounts.commitment.finalize_unappealed(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.slash_bps,
        )
    }

    pub fn resolve_appeal(ctx: Context<ReviewerAction>, outcome: Outcome) -> Result<()> {
        ctx.accounts.commitment.resolve_appeal(
            Clock::get()?.unix_timestamp,
            outcome,
            ctx.accounts.policy.config.slash_bps,
        )
    }

    pub fn cancel_timed_out(ctx: Context<CommitmentAction>) -> Result<()> {
        ctx.accounts
            .commitment
            .cancel_timed_out(Clock::get()?.unix_timestamp)
    }

    pub fn cancel_incident(ctx: Context<OperatorAction>) -> Result<()> {
        ctx.accounts
            .commitment
            .cancel_incident(Clock::get()?.unix_timestamp)
    }

    pub fn set_enrollment_paused(ctx: Context<SetEnrollmentPaused>, paused: bool) -> Result<()> {
        ctx.accounts.enrollment.paused = paused;
        Ok(())
    }

    pub fn settle_commitment(ctx: Context<SettleCommitment>) -> Result<()> {
        let accounts = ctx.accounts;
        require!(
            accounts.commitment.state == CommitmentState::Final,
            LockInError::CommitmentNotFinal
        );
        let funds = accounts
            .commitment
            .funds
            .ok_or(LockInError::CommitmentNotFinal)?;
        let policy = accounts.policy.key();
        let learner = accounts.learner.key();
        let seeds: &[&[u8]] = &[
            b"commitment",
            policy.as_ref(),
            learner.as_ref(),
            &[ctx.bumps.commitment],
        ];

        if funds.slash > 0 {
            let slash_token = accounts
                .slash_token
                .as_ref()
                .ok_or(LockInError::InvalidSlashDestination)?;
            let destination = accounts.policy.config.slash_destination;
            let mint = accounts.mint.key();
            require_keys_eq!(
                slash_token.key(),
                get_associated_token_address(&destination, &mint),
                LockInError::InvalidSlashDestination
            );
            require_keys_eq!(
                slash_token.owner,
                destination,
                LockInError::InvalidSlashDestination
            );
            require_keys_eq!(slash_token.mint, mint, LockInError::WrongMint);
            transfer_from_vault(accounts, slash_token.to_account_info(), funds.slash, seeds)?;
        }
        if funds.refund > 0 {
            transfer_from_vault(
                accounts,
                accounts.learner_token.to_account_info(),
                funds.refund,
                seeds,
            )?;
        }
        accounts.commitment.state = CommitmentState::Settled;
        accounts.commitment.settled_at = Some(Clock::get()?.unix_timestamp);
        Ok(())
    }

    pub fn initialize_protocol_config(
        ctx: Context<InitializeProtocolConfig>,
        max_slash_bps: u16,
    ) -> Result<()> {
        let protocol = &mut ctx.accounts.protocol_config;
        protocol.authority = ctx.accounts.authority.key();
        protocol.set_cap(max_slash_bps)
    }

    pub fn update_protocol_config(
        ctx: Context<UpdateProtocolConfig>,
        max_slash_bps: u16,
    ) -> Result<()> {
        ctx.accounts.protocol_config.set_cap(max_slash_bps)
    }

    pub fn initialize_cohort_v2(
        ctx: Context<InitializeCohortV2>,
        config: CohortConfigV2,
    ) -> Result<()> {
        let accounts = ctx.accounts;
        initialize_policy_v2(
            accounts.operator.key(),
            &accounts.mint,
            &accounts.protocol_config,
            &mut accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.bonus_pool,
            config,
            false,
        )
    }

    pub fn initialize_self_paced_cohort_v2(
        ctx: Context<InitializeSelfPacedCohortV2>,
        config: CohortConfigV2,
        course_duration_seconds: i64,
        extension_seconds: i64,
    ) -> Result<()> {
        let accounts = ctx.accounts;
        let schedule = SelfPacedSchedule {
            policy: accounts.policy.key(),
            course_duration_seconds,
            extension_seconds,
        };
        schedule.validate(config.enrollment_closes_at, config.course_deadline_at)?;
        initialize_policy_v2(
            accounts.operator.key(),
            &accounts.mint,
            &accounts.protocol_config,
            &mut accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.bonus_pool,
            config,
            false,
        )?;
        accounts.schedule.set_inner(schedule);
        Ok(())
    }

    pub fn initialize_open_course_v2(
        ctx: Context<InitializeOpenCourseV2>,
        config: CohortConfigV2,
        course_duration_seconds: i64,
        extension_seconds: i64,
    ) -> Result<()> {
        let accounts = ctx.accounts;
        let policy = accounts.policy.key();
        let schedule = SelfPacedSchedule {
            policy,
            course_duration_seconds,
            extension_seconds,
        };
        open_course_cutoff(&schedule, &config, Clock::get()?.unix_timestamp)?;
        initialize_policy_v2(
            accounts.operator.key(),
            &accounts.mint,
            &accounts.protocol_config,
            &mut accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.bonus_pool,
            config,
            true,
        )?;
        accounts.schedule.set_inner(schedule);
        accounts.reward_pool.set_inner(FixedRewardPool {
            policy,
            reserved: 0,
        });
        Ok(())
    }

    pub fn initialize_hybrid_cohort_v2(
        ctx: Context<InitializeHybridCohortV2>,
        config: CohortConfigV2,
        price: u64,
        cashback: u64,
    ) -> Result<()> {
        let accounts = ctx.accounts;
        let creator = accounts.creator.key();
        require!(
            creator != Pubkey::default() && creator != accounts.offer.key(),
            LockInError::InvalidPolicy
        );
        require!(
            price > 0 && cashback > 0 && config.principal.checked_add(price).is_some(),
            LockInError::InvalidHybridAmounts
        );
        let prefund = cashback
            .checked_mul(u64::from(config.enrollment_cap))
            .ok_or(LockInError::InvalidHybridAmounts)?;
        initialize_policy_v2(
            accounts.operator.key(),
            &accounts.mint,
            &accounts.protocol_config,
            &mut accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.bonus_pool,
            config,
            false,
        )?;
        transfer_v2(
            accounts.token_program.key(),
            &accounts.mint,
            accounts.sponsor_token.to_account_info(),
            accounts.cashback_vault.to_account_info(),
            accounts.sponsor.to_account_info(),
            prefund,
            &[],
        )?;
        accounts.offer.set_inner(HybridOffer {
            policy: accounts.policy.key(),
            creator,
            sponsor: accounts.sponsor.key(),
            price,
            cashback,
            unused_cashback_reclaimed: false,
        });
        Ok(())
    }

    pub fn grant_permit_v2(ctx: Context<GrantPermitV2>, learner: Pubkey) -> Result<()> {
        ctx.accounts.permit.set_inner(EnrollmentPermit {
            policy: ctx.accounts.policy.key(),
            learner,
        });
        Ok(())
    }

    pub fn open_commitment_v2(ctx: Context<OpenCommitmentV2>) -> Result<()> {
        let accounts = ctx.accounts;
        validate_fixed_policy(
            accounts.policy.key(),
            accounts.policy.operator,
            &accounts.policy.config.cohort_id,
        )?;
        let now = Clock::get()?.unix_timestamp;
        let cutoff_at = accounts.policy.config.course_deadline_at;
        fund_commitment_v2(
            &accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.commitment,
            CommitmentFunding {
                learner: accounts.learner.to_account_info(),
                mint: &accounts.mint,
                learner_token: accounts.learner_token.to_account_info(),
                vault: accounts.vault.to_account_info(),
                token_program: accounts.token_program.key(),
            },
            now,
            cutoff_at,
            false,
        )
    }

    pub fn open_self_paced_commitment_v2(ctx: Context<OpenSelfPacedCommitmentV2>) -> Result<()> {
        let accounts = ctx.accounts;
        require!(
            !is_open_course(&accounts.policy),
            LockInError::WrongCohortMode
        );
        let now = Clock::get()?.unix_timestamp;
        let cutoff_at = accounts.schedule.cutoff(now)?;
        fund_commitment_v2(
            &accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.commitment,
            CommitmentFunding {
                learner: accounts.learner.to_account_info(),
                mint: &accounts.mint,
                learner_token: accounts.learner_token.to_account_info(),
                vault: accounts.vault.to_account_info(),
                token_program: accounts.token_program.key(),
            },
            now,
            cutoff_at,
            false,
        )
    }

    pub fn open_hybrid_commitment_v2(ctx: Context<OpenHybridCommitmentV2>) -> Result<()> {
        let accounts = ctx.accounts;
        let now = Clock::get()?.unix_timestamp;
        let cutoff_at = accounts.policy.config.course_deadline_at;
        fund_commitment_v2(
            &accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.commitment,
            CommitmentFunding {
                learner: accounts.learner.to_account_info(),
                mint: &accounts.mint,
                learner_token: accounts.learner_token.to_account_info(),
                vault: accounts.vault.to_account_info(),
                token_program: accounts.token_program.key(),
            },
            now,
            cutoff_at,
            false,
        )?;
        transfer_v2(
            accounts.token_program.key(),
            &accounts.mint,
            accounts.learner_token.to_account_info(),
            accounts.purchase_vault.to_account_info(),
            accounts.learner.to_account_info(),
            accounts.offer.price,
            &[],
        )?;
        accounts.receipt.set_inner(HybridReceipt {
            commitment: accounts.commitment.key(),
            settled_at: None,
        });
        Ok(())
    }

    pub fn open_course_commitment_v2(ctx: Context<OpenCourseCommitmentV2>) -> Result<()> {
        let accounts = ctx.accounts;
        require!(!accounts.enrollment.paused, LockInError::EnrollmentClosed);
        let now = Clock::get()?.unix_timestamp;
        let cutoff_at = open_course_cutoff(&accounts.schedule, &accounts.policy.config, now)?;
        let amount = accounts.policy.config.principal / 10;
        let reserved = accounts
            .reward_pool
            .reserved
            .checked_add(amount)
            .ok_or(LockInError::RewardPoolInsufficient)?;
        require!(
            amount > 0 && reserved <= accounts.bonus_vault.amount,
            LockInError::RewardPoolInsufficient
        );
        fund_commitment_v2(
            &accounts.policy,
            &mut accounts.enrollment,
            &mut accounts.commitment,
            CommitmentFunding {
                learner: accounts.learner.to_account_info(),
                mint: &accounts.mint,
                learner_token: accounts.learner_token.to_account_info(),
                vault: accounts.vault.to_account_info(),
                token_program: accounts.token_program.key(),
            },
            now,
            cutoff_at,
            true,
        )?;
        accounts.reward_pool.reserved = reserved;
        accounts.reward_receipt.set_inner(FixedRewardReceipt {
            commitment: accounts.commitment.key(),
            amount,
            settled_at: None,
        });
        Ok(())
    }

    pub fn extend_self_paced_commitment_v2(
        ctx: Context<ExtendSelfPacedCommitmentV2>,
    ) -> Result<()> {
        let accounts = ctx.accounts;
        let now = Clock::get()?.unix_timestamp;
        let config = &accounts.policy.config;
        let latest_cutoff = if is_open_course(&accounts.policy) {
            i64::MAX
        } else {
            config.course_deadline_at
        };
        accounts.commitment.extend(
            now,
            accounts.schedule.extension_seconds,
            latest_cutoff,
            config.review_seconds,
        )?;
        accounts.extension.set_inner(CommitmentExtension {
            commitment: accounts.commitment.key(),
            used_at: now,
        });
        Ok(())
    }

    pub fn request_withdrawal_v2(ctx: Context<LearnerActionV2>) -> Result<()> {
        ctx.accounts.commitment.withdraw(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.review_seconds,
        )
    }

    pub fn record_pass_v2(ctx: Context<RecordPassV2>, submission_received_at: i64) -> Result<()> {
        ctx.accounts
            .commitment
            .record_pass(submission_received_at, Clock::get()?.unix_timestamp)?;
        if !is_open_course(&ctx.accounts.policy) {
            ctx.accounts
                .bonus_pool
                .note_pass(ctx.accounts.commitment.principal)?;
        }
        Ok(())
    }

    pub fn record_provisional_fail_v2(ctx: Context<VerifierActionV2>) -> Result<()> {
        ctx.accounts.commitment.provisional_fail(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.appeal_seconds,
        )
    }

    pub fn appeal_v2(ctx: Context<LearnerActionV2>) -> Result<()> {
        ctx.accounts.commitment.appeal(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.appeal_review_seconds,
        )
    }

    pub fn finalize_unappealed_fail_v2(ctx: Context<CommitmentActionV2>) -> Result<()> {
        ctx.accounts.commitment.finalize_unappealed(
            Clock::get()?.unix_timestamp,
            ctx.accounts.policy.config.slash_bps,
        )
    }

    pub fn resolve_appeal_v2(ctx: Context<ReviewerActionV2>, outcome: Outcome) -> Result<()> {
        ctx.accounts.commitment.resolve_appeal(
            Clock::get()?.unix_timestamp,
            outcome,
            ctx.accounts.policy.config.slash_bps,
        )?;
        if outcome == Outcome::Pass && !is_open_course(&ctx.accounts.policy) {
            ctx.accounts
                .bonus_pool
                .note_pass(ctx.accounts.commitment.principal)?;
        }
        Ok(())
    }

    pub fn cancel_timed_out_v2(ctx: Context<CommitmentActionV2>) -> Result<()> {
        ctx.accounts
            .commitment
            .cancel_timed_out(Clock::get()?.unix_timestamp)
    }

    pub fn cancel_incident_v2(ctx: Context<OperatorActionV2>, reason_hash: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(reason_hash != [0; 32], LockInError::MissingIncidentReason);
        require!(
            now < ctx.accounts.policy.config.pool_finalize_deadline_at,
            LockInError::IncidentWindowClosed
        );
        ctx.accounts.commitment.cancel_incident(now)?;
        emit!(IncidentCancelledV2 {
            policy: ctx.accounts.policy.key(),
            commitment: ctx.accounts.commitment.key(),
            reason_hash,
        });
        Ok(())
    }

    pub fn set_enrollment_paused_v2(
        ctx: Context<SetEnrollmentPausedV2>,
        paused: bool,
    ) -> Result<()> {
        ctx.accounts.enrollment.paused = paused;
        Ok(())
    }

    pub fn settle_commitment_v2(ctx: Context<SettleCommitmentV2>) -> Result<()> {
        let accounts = ctx.accounts;
        require!(
            accounts.commitment.state == CommitmentState::Final,
            LockInError::CommitmentNotFinal
        );
        let funds = accounts
            .commitment
            .funds
            .ok_or(LockInError::CommitmentNotFinal)?;
        let policy = accounts.policy.key();
        let learner = accounts.learner.key();
        let seeds: &[&[u8]] = &[
            b"commitment",
            policy.as_ref(),
            learner.as_ref(),
            &[ctx.bumps.commitment],
        ];
        if !is_open_course(&accounts.policy) {
            accounts.bonus_pool.note_settlement(funds.slash)?;
        }
        for (amount, destination) in [
            (funds.refund, accounts.learner_token.to_account_info()),
            (funds.slash, accounts.bonus_vault.to_account_info()),
        ] {
            transfer_v2(
                accounts.token_program.key(),
                &accounts.mint,
                accounts.vault.to_account_info(),
                destination,
                accounts.commitment.to_account_info(),
                amount,
                &[seeds],
            )?;
        }
        accounts.commitment.state = CommitmentState::Settled;
        accounts.commitment.settled_at = Some(Clock::get()?.unix_timestamp);
        Ok(())
    }

    pub fn settle_hybrid_payment_v2(ctx: Context<SettleHybridPaymentV2>) -> Result<()> {
        let accounts = ctx.accounts;
        require!(
            accounts.receipt.settled_at.is_none(),
            LockInError::HybridPaymentAlreadySettled
        );
        require!(
            accounts.commitment.state == CommitmentState::Settled,
            LockInError::PrincipalNotSettled
        );
        let outcome = accounts
            .commitment
            .outcome
            .ok_or(LockInError::WrongCommitmentState)?;
        let price_recipient = match outcome {
            Outcome::Pass | Outcome::Fail => accounts.creator_token.to_account_info(),
            Outcome::Cancelled => accounts.learner_token.to_account_info(),
        };
        let cashback_recipient = match outcome {
            Outcome::Pass => accounts.learner_token.to_account_info(),
            Outcome::Fail | Outcome::Cancelled => accounts.sponsor_token.to_account_info(),
        };
        let policy = accounts.policy.key();
        let seeds: &[&[u8]] = &[b"hybrid_offer", policy.as_ref(), &[ctx.bumps.offer]];
        for (from, to, amount) in [
            (
                accounts.purchase_vault.to_account_info(),
                price_recipient,
                accounts.offer.price,
            ),
            (
                accounts.cashback_vault.to_account_info(),
                cashback_recipient,
                accounts.offer.cashback,
            ),
        ] {
            transfer_v2(
                accounts.token_program.key(),
                &accounts.mint,
                from,
                to,
                accounts.offer.to_account_info(),
                amount,
                &[seeds],
            )?;
        }
        accounts.receipt.settled_at = Some(Clock::get()?.unix_timestamp);
        Ok(())
    }

    pub fn reclaim_unused_hybrid_cashback_v2(
        ctx: Context<ReclaimUnusedHybridCashbackV2>,
    ) -> Result<()> {
        let accounts = ctx.accounts;
        let config = &accounts.policy.config;
        require!(
            Clock::get()?.unix_timestamp >= config.enrollment_closes_at,
            LockInError::WindowStillOpen
        );
        require!(
            !accounts.offer.unused_cashback_reclaimed,
            LockInError::UnusedHybridCashbackAlreadyReclaimed
        );
        let unused_seats = config
            .enrollment_cap
            .checked_sub(accounts.enrollment.count)
            .ok_or(LockInError::InvalidHybridAmounts)?;
        let reclaimable = accounts
            .offer
            .cashback
            .checked_mul(u64::from(unused_seats))
            .ok_or(LockInError::InvalidHybridAmounts)?;
        let policy = accounts.policy.key();
        let seeds: &[&[u8]] = &[b"hybrid_offer", policy.as_ref(), &[ctx.bumps.offer]];
        transfer_v2(
            accounts.token_program.key(),
            &accounts.mint,
            accounts.cashback_vault.to_account_info(),
            accounts.sponsor_token.to_account_info(),
            accounts.offer.to_account_info(),
            reclaimable,
            &[seeds],
        )?;
        accounts.offer.unused_cashback_reclaimed = true;
        Ok(())
    }

    pub fn settle_fixed_reward_v2(ctx: Context<SettleFixedRewardV2>) -> Result<()> {
        let accounts = ctx.accounts;
        require!(
            accounts.reward_receipt.settled_at.is_none(),
            LockInError::FixedRewardAlreadySettled
        );
        require!(
            accounts.commitment.state == CommitmentState::Settled,
            LockInError::FixedRewardPrincipalNotSettled
        );
        let outcome = accounts
            .commitment
            .outcome
            .ok_or(LockInError::WrongCommitmentState)?;
        let amount = accounts.reward_receipt.amount;
        accounts.reward_pool.reserved = accounts
            .reward_pool
            .reserved
            .checked_sub(amount)
            .ok_or(LockInError::PoolAccounting)?;
        if outcome == Outcome::Pass {
            let policy = accounts.policy.key();
            let seeds: &[&[u8]] = &[b"bonus_pool", policy.as_ref(), &[ctx.bumps.bonus_pool]];
            transfer_v2(
                accounts.token_program.key(),
                &accounts.mint,
                accounts.bonus_vault.to_account_info(),
                accounts.learner_token.to_account_info(),
                accounts.bonus_pool.to_account_info(),
                amount,
                &[seeds],
            )?;
        }
        accounts.reward_receipt.settled_at = Some(Clock::get()?.unix_timestamp);
        Ok(())
    }

    pub fn finalize_bonus_pool_v2(ctx: Context<FinalizeBonusPoolV2>) -> Result<()> {
        require!(
            !is_open_course(&ctx.accounts.policy),
            LockInError::WrongCohortMode
        );
        let config = &ctx.accounts.policy.config;
        ctx.accounts.bonus_pool.finalize(
            Clock::get()?.unix_timestamp,
            config.enrollment_closes_at,
            ctx.accounts.enrollment.count,
            config.protocol_fee_bps,
            config.claim_duration_seconds,
        )
    }

    pub fn claim_bonus_v2(ctx: Context<ClaimBonusV2>) -> Result<()> {
        let accounts = ctx.accounts;
        require!(
            accounts.commitment.state == CommitmentState::Settled
                && accounts.commitment.outcome == Some(Outcome::Pass),
            LockInError::NoBonusAvailable
        );
        let now = Clock::get()?.unix_timestamp;
        let bonus = accounts.bonus_pool.pay_bonus(
            now,
            accounts.commitment.principal,
            accounts.policy.config.bonus_cap_bps,
        )?;
        let policy = accounts.policy.key();
        let seeds: &[&[u8]] = &[b"bonus_pool", policy.as_ref(), &[ctx.bumps.bonus_pool]];
        transfer_v2(
            accounts.token_program.key(),
            &accounts.mint,
            accounts.bonus_vault.to_account_info(),
            accounts.learner_token.to_account_info(),
            accounts.bonus_pool.to_account_info(),
            bonus,
            &[seeds],
        )?;
        accounts.bonus_claim.set_inner(BonusClaim {
            pool: accounts.bonus_pool.key(),
            commitment: accounts.commitment.key(),
            amount: bonus,
            claimed_at: now,
        });
        Ok(())
    }

    pub fn close_bonus_pool_v2(ctx: Context<CloseBonusPoolV2>) -> Result<()> {
        let accounts = ctx.accounts;
        let (fee, reserve) = accounts
            .bonus_pool
            .close_distribution(Clock::get()?.unix_timestamp)?;
        let policy = accounts.policy.key();
        let seeds: &[&[u8]] = &[b"bonus_pool", policy.as_ref(), &[ctx.bumps.bonus_pool]];
        for (amount, destination, token_account) in [
            (
                fee,
                accounts.policy.config.fee_destination,
                accounts.fee_token.as_ref(),
            ),
            (
                reserve,
                Some(accounts.policy.config.reserve),
                accounts.reserve_token.as_ref(),
            ),
        ] {
            if amount == 0 {
                continue;
            }
            let wallet = destination.ok_or(LockInError::InvalidPoolDestination)?;
            let token_account = token_account.ok_or(LockInError::InvalidPoolDestination)?;
            check_pool_destination(token_account, &wallet, &accounts.mint.key())?;
            transfer_v2(
                accounts.token_program.key(),
                &accounts.mint,
                accounts.bonus_vault.to_account_info(),
                token_account.to_account_info(),
                accounts.bonus_pool.to_account_info(),
                amount,
                &[seeds],
            )?;
        }
        Ok(())
    }
}

fn check_pool_destination(
    token_account: &Account<TokenAccount>,
    wallet: &Pubkey,
    mint: &Pubkey,
) -> Result<()> {
    require_keys_eq!(
        token_account.key(),
        get_associated_token_address(wallet, mint),
        LockInError::InvalidPoolDestination
    );
    require_keys_eq!(
        token_account.owner,
        *wallet,
        LockInError::InvalidPoolDestination
    );
    require_keys_eq!(token_account.mint, *mint, LockInError::WrongMint);
    Ok(())
}

fn initialize_policy_v2(
    operator: Pubkey,
    mint: &Account<Mint>,
    protocol_config: &ProtocolConfig,
    policy: &mut Account<CohortPolicyV2>,
    enrollment: &mut Account<CohortEnrollment>,
    bonus_pool: &mut Account<CohortBonusPool>,
    config: CohortConfigV2,
    open_course: bool,
) -> Result<()> {
    require_eq!(mint.decimals, 6, LockInError::WrongMintDecimals);
    config.validate(operator, protocol_config, open_course)?;
    let bonus_pool_key = bonus_pool.key();
    require!(
        config.reserve != bonus_pool_key && config.fee_destination != Some(bonus_pool_key),
        LockInError::InvalidPoolDestination
    );
    policy.set_inner(CohortPolicyV2 {
        operator,
        mint: mint.key(),
        token_program: token::ID,
        max_slash_bps: protocol_config.max_slash_bps,
        config,
    });
    enrollment.set_inner(CohortEnrollment {
        count: 0,
        paused: false,
    });
    bonus_pool.set_inner(CohortBonusPool {
        policy: policy.key(),
        ..CohortBonusPool::default()
    });
    Ok(())
}

fn validate_fixed_policy(policy: Pubkey, operator: Pubkey, cohort_id: &[u8; 16]) -> Result<()> {
    let (fixed_policy, _) =
        Pubkey::find_program_address(&[b"cohort_v2", operator.as_ref(), cohort_id], &ID);
    require_keys_eq!(policy, fixed_policy, LockInError::WrongCohortMode);
    Ok(())
}

fn is_open_course(policy: &Account<CohortPolicyV2>) -> bool {
    let (open_policy, _) = Pubkey::find_program_address(
        &[
            b"cohort_open_v2",
            policy.operator.as_ref(),
            &policy.config.cohort_id,
        ],
        &ID,
    );
    policy.key() == open_policy
}

fn open_course_cutoff(
    schedule: &SelfPacedSchedule,
    config: &CohortConfigV2,
    now: i64,
) -> Result<i64> {
    require!(
        schedule.course_duration_seconds > 0 && schedule.extension_seconds > 0,
        LockInError::InvalidPolicy
    );
    let cutoff = schedule.cutoff(now)?;
    let extended = deadline(cutoff, schedule.extension_seconds)?;
    let review_due = deadline(extended, config.review_seconds)?;
    let appeal_closes = deadline(review_due, config.appeal_seconds)?;
    deadline(appeal_closes, config.appeal_review_seconds)?;
    Ok(cutoff)
}

struct CommitmentFunding<'a, 'info> {
    learner: AccountInfo<'info>,
    mint: &'a Account<'info, Mint>,
    learner_token: AccountInfo<'info>,
    vault: AccountInfo<'info>,
    token_program: Pubkey,
}

fn fund_commitment_v2<'info>(
    policy: &Account<'info, CohortPolicyV2>,
    enrollment: &mut Account<'info, CohortEnrollment>,
    commitment: &mut Account<'info, Commitment>,
    funding: CommitmentFunding<'_, 'info>,
    now: i64,
    cutoff_at: i64,
    open_course: bool,
) -> Result<()> {
    let config = &policy.config;
    require!(
        !enrollment.paused
            && (open_course
                || (now >= config.enrollment_opens_at && now < config.enrollment_closes_at)),
        LockInError::EnrollmentClosed
    );
    require!(
        open_course || enrollment.count < config.enrollment_cap,
        LockInError::EnrollmentCapReached
    );
    let next_count = enrollment
        .count
        .checked_add(1)
        .ok_or(LockInError::EnrollmentCapReached)?;
    let review_due_at = deadline(cutoff_at, config.review_seconds)?;
    let learner = funding.learner.key();
    transfer_v2(
        funding.token_program,
        funding.mint,
        funding.learner_token,
        funding.vault,
        funding.learner,
        config.principal,
        &[],
    )?;
    commitment.set_inner(Commitment {
        policy: policy.key(),
        learner,
        principal: config.principal,
        state: CommitmentState::Active,
        outcome: None,
        funds: None,
        locked_at: now,
        cutoff_at,
        review_due_at,
        finalized_at: None,
        settled_at: None,
        withdrawn_at: None,
        appeal_closes_at: None,
        appeal_review_due_at: None,
    });
    enrollment.count = next_count;
    Ok(())
}

fn transfer_v2<'info>(
    token_program: Pubkey,
    mint: &Account<'info, Mint>,
    from: AccountInfo<'info>,
    to: AccountInfo<'info>,
    authority: AccountInfo<'info>,
    amount: u64,
    signer_seeds: &[&[&[u8]]],
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    token::transfer_checked(
        CpiContext::new_with_signer(
            token_program,
            TransferChecked {
                from,
                mint: mint.to_account_info(),
                to,
                authority,
            },
            signer_seeds,
        ),
        amount,
        mint.decimals,
    )
}

fn transfer_from_vault<'info>(
    accounts: &SettleCommitment<'info>,
    destination: AccountInfo<'info>,
    amount: u64,
    seeds: &[&[u8]],
) -> Result<()> {
    token::transfer_checked(
        CpiContext::new_with_signer(
            accounts.token_program.key(),
            TransferChecked {
                from: accounts.vault.to_account_info(),
                mint: accounts.mint.to_account_info(),
                to: destination,
                authority: accounts.commitment.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        accounts.mint.decimals,
    )
}

#[error_code]
pub enum LockInError {
    #[msg("The cohort policy is invalid.")]
    InvalidPolicy,
    #[msg("The test mint must use six decimals.")]
    WrongMintDecimals,
    #[msg("The mint differs from the cohort policy.")]
    WrongMint,
    #[msg("Only the cohort operator may perform this action.")]
    UnauthorizedOperator,
    #[msg("Only the assigned verifier may record the initial result.")]
    UnauthorizedVerifier,
    #[msg("Enrollment is closed.")]
    EnrollmentClosed,
    #[msg("The cohort has reached its enrollment cap.")]
    EnrollmentCapReached,
    #[msg("The commitment is not active.")]
    CommitmentNotActive,
    #[msg("The review window has expired.")]
    ReviewExpired,
    #[msg("The submission receipt is outside the allowed window.")]
    InvalidSubmissionTime,
    #[msg("The commitment has no unsettled final outcome.")]
    CommitmentNotFinal,
    #[msg("Withdrawal is closed or already recorded.")]
    WithdrawalClosed,
    #[msg("Submission cutoff has not been reached.")]
    CutoffPending,
    #[msg("This action is unavailable in the current commitment state.")]
    WrongCommitmentState,
    #[msg("The appeal or appeal review deadline has passed.")]
    AppealExpired,
    #[msg("The deadline has not been reached.")]
    WindowStillOpen,
    #[msg("Provide the slash recipient's associated token account.")]
    InvalidSlashDestination,
    #[msg("Only the assigned appeal reviewer may resolve an appeal.")]
    UnauthorizedReviewer,
    #[msg("Only the protocol authority may manage the protocol configuration.")]
    UnauthorizedProtocol,
    #[msg("The slash rate exceeds the protocol cap.")]
    SlashCapExceeded,
    #[msg("The cohort roles must have separate valid addresses.")]
    InvalidPoolRoles,
    #[msg("Provide the policy's canonical pool destination token account.")]
    InvalidPoolDestination,
    #[msg("The bonus pool is not open.")]
    PoolNotOpen,
    #[msg("Enrollment must be closed and every commitment settled.")]
    PoolNotReady,
    #[msg("The bonus pool is not finalized or is already closed.")]
    PoolNotFinalized,
    #[msg("The bonus claim window has expired.")]
    BonusClaimExpired,
    #[msg("There is no payable bonus for this commitment.")]
    NoBonusAvailable,
    #[msg("The bonus claim window is still open.")]
    BonusClaimWindowOpen,
    #[msg("Bonus pool accounting exceeded its bounds.")]
    PoolAccounting,
    #[msg("Provide a nonzero incident reason hash.")]
    MissingIncidentReason,
    #[msg("The incident cancellation window has expired.")]
    IncidentWindowClosed,
    #[msg("Use the commitment instruction for this cohort mode.")]
    WrongCohortMode,
    #[msg("The commitment can no longer be extended.")]
    ExtensionClosed,
    #[msg("The hybrid price, cashback, or reserve is outside its allowed bounds.")]
    InvalidHybridAmounts,
    #[msg("Settle the commitment principal before settling its hybrid payment.")]
    PrincipalNotSettled,
    #[msg("The hybrid payment has already been settled.")]
    HybridPaymentAlreadySettled,
    #[msg("Unused hybrid cashback has already been reclaimed.")]
    UnusedHybridCashbackAlreadyReclaimed,
    #[msg("The reward pool does not have enough unreserved funds.")]
    RewardPoolInsufficient,
    #[msg("This fixed reward has already been settled.")]
    FixedRewardAlreadySettled,
    #[msg("Settle the commitment principal before settling its fixed reward.")]
    FixedRewardPrincipalNotSettled,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixed_policy_validation_checks_the_canonical_address() {
        let operator = Pubkey::new_unique();
        let cohort_id = [4; 16];
        let (fixed_policy, _) =
            Pubkey::find_program_address(&[b"cohort_v2", operator.as_ref(), &cohort_id], &ID);
        let (self_paced_policy, _) =
            Pubkey::find_program_address(&[b"cohort_sp_v2", operator.as_ref(), &cohort_id], &ID);

        validate_fixed_policy(fixed_policy, operator, &cohort_id).unwrap();
        assert!(validate_fixed_policy(self_paced_policy, operator, &cohort_id).is_err());
        assert!(validate_fixed_policy(fixed_policy, operator, &[5; 16]).is_err());
    }
}
