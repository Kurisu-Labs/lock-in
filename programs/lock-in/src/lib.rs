use anchor_lang::prelude::*;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::{self, TransferChecked};

mod contexts;
mod state;

pub use contexts::*;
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
}
