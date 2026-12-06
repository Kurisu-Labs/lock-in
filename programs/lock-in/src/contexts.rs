use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    CohortConfig, CohortEnrollment, CohortPolicy, Commitment, EnrollmentPermit, LockInError,
};

#[derive(Accounts)]
#[instruction(config: CohortConfig)]
pub struct InitializeCohort<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(
        init, payer = operator, space = 8 + CohortPolicy::INIT_SPACE,
        seeds = [b"cohort", operator.key().as_ref(), config.cohort_id.as_ref()], bump,
    )]
    pub policy: Account<'info, CohortPolicy>,
    #[account(
        init, payer = operator, space = 8 + CohortEnrollment::INIT_SPACE,
        seeds = [b"enrollment", policy.key().as_ref()], bump,
    )]
    pub enrollment: Account<'info, CohortEnrollment>,
    pub mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(learner: Pubkey)]
pub struct GrantPermit<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(has_one = operator @ LockInError::UnauthorizedOperator)]
    pub policy: Account<'info, CohortPolicy>,
    #[account(
        init, payer = operator, space = 8 + EnrollmentPermit::INIT_SPACE,
        seeds = [b"permit", policy.key().as_ref(), learner.as_ref()], bump,
    )]
    pub permit: Account<'info, EnrollmentPermit>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OpenCommitment<'info> {
    #[account(mut)]
    pub learner: Signer<'info>,
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(seeds = [b"permit", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub permit: Account<'info, EnrollmentPermit>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    #[account(
        init, payer = learner, space = 8 + Commitment::INIT_SPACE,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump,
    )]
    pub commitment: Account<'info, Commitment>,
    #[account(
        init, payer = learner, seeds = [b"vault", commitment.key().as_ref()], bump,
        token::mint = mint, token::authority = commitment,
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RecordPass<'info> {
    #[account(address = policy.config.verifier @ LockInError::UnauthorizedVerifier)]
    pub verifier: Signer<'info>,
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct LearnerAction<'info> {
    pub learner: Signer<'info>,
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, has_one = policy, has_one = learner)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct CommitmentAction<'info> {
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct ReviewerAction<'info> {
    #[account(address = policy.config.appeal_reviewer @ LockInError::UnauthorizedReviewer)]
    pub reviewer: Signer<'info>,
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct OperatorAction<'info> {
    pub operator: Signer<'info>,
    #[account(has_one = operator @ LockInError::UnauthorizedOperator)]
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct SetEnrollmentPaused<'info> {
    pub operator: Signer<'info>,
    #[account(has_one = operator @ LockInError::UnauthorizedOperator)]
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
}

#[derive(Accounts)]
pub struct SettleCommitment<'info> {
    pub policy: Account<'info, CohortPolicy>,
    #[account(mut, has_one = policy, has_one = learner,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump,
    )]
    pub commitment: Account<'info, Commitment>,
    /// CHECK: Commitment binds this wallet. It supplies the destination ATA authority.
    pub learner: UncheckedAccount<'info>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"vault", commitment.key().as_ref()], bump,
        token::mint = mint, token::authority = commitment,
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    #[account(mut, dup)]
    pub slash_token: Option<Account<'info, TokenAccount>>,
}
