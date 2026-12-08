use anchor_lang::prelude::*;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::{self, Mint, TokenAccount, TransferChecked};

mod contexts;
mod contexts_v2;
mod pool;
mod state;

pub use contexts::*;
pub use contexts_v2::*;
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
        let operator = accounts.operator.key();
        require_eq!(accounts.mint.decimals, 6, LockInError::WrongMintDecimals);
        config.validate(operator, &accounts.protocol_config)?;
        let bonus_pool = accounts.bonus_pool.key();
        require!(
            config.reserve != bonus_pool && config.fee_destination != Some(bonus_pool),
            LockInError::InvalidPoolDestination
        );
        accounts.policy.set_inner(CohortPolicyV2 {
            operator,
            mint: accounts.mint.key(),
            token_program: token::ID,
            max_slash_bps: accounts.protocol_config.max_slash_bps,
            config,
        });
        accounts.enrollment.set_inner(CohortEnrollment {
            count: 0,
            paused: false,
        });
        accounts.bonus_pool.set_inner(CohortBonusPool {
            policy: accounts.policy.key(),
            ..CohortBonusPool::default()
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
        let review_due_at = deadline(config.course_deadline_at, config.review_seconds)?;
        transfer_v2(
            accounts.token_program.key(),
            &accounts.mint,
            accounts.learner_token.to_account_info(),
            accounts.vault.to_account_info(),
            accounts.learner.to_account_info(),
            config.principal,
            &[],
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
        ctx.accounts
            .bonus_pool
            .note_pass(ctx.accounts.commitment.principal)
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
        if outcome == Outcome::Pass {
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
        accounts.bonus_pool.note_settlement(funds.slash)?;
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

    pub fn finalize_bonus_pool_v2(ctx: Context<FinalizeBonusPoolV2>) -> Result<()> {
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
}
