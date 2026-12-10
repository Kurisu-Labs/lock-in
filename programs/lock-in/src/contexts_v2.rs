use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{Mint, Token, TokenAccount},
};

use crate::{
    program::LockIn, BonusClaim, CohortBonusPool, CohortConfigV2, CohortEnrollment, CohortPolicyV2,
    Commitment, CommitmentExtension, EnrollmentPermit, FixedRewardPool, FixedRewardReceipt,
    LockInError, ProtocolConfig, SelfPacedSchedule,
};

#[derive(Accounts)]
pub struct InitializeProtocolConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    pub program: Program<'info, LockIn>,
    #[account(
        constraint = program.programdata_address()? == Some(program_data.key()) @ LockInError::UnauthorizedProtocol,
        constraint = program_data.upgrade_authority_address == Some(authority.key()) @ LockInError::UnauthorizedProtocol,
    )]
    pub program_data: Account<'info, ProgramData>,
    #[account(init, payer = authority, space = 8 + ProtocolConfig::INIT_SPACE, seeds = [b"protocol_config"], bump)]
    pub protocol_config: Account<'info, ProtocolConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateProtocolConfig<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [b"protocol_config"], bump, has_one = authority @ LockInError::UnauthorizedProtocol)]
    pub protocol_config: Account<'info, ProtocolConfig>,
}

#[derive(Accounts)]
#[instruction(config: CohortConfigV2)]
pub struct InitializeCohortV2<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"protocol_config"], bump)]
    pub protocol_config: Account<'info, ProtocolConfig>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = operator, space = 8 + CohortPolicyV2::INIT_SPACE,
        seeds = [b"cohort_v2", operator.key().as_ref(), config.cohort_id.as_ref()], bump)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(init, payer = operator, space = 8 + CohortEnrollment::INIT_SPACE,
        seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(init, payer = operator, space = 8 + CohortBonusPool::INIT_SPACE,
        seeds = [b"bonus_pool", policy.key().as_ref()], bump)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(init_if_needed, payer = operator, associated_token::mint = mint,
        associated_token::authority = bonus_pool, associated_token::token_program = token_program)]
    pub bonus_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(config: CohortConfigV2)]
pub struct InitializeSelfPacedCohortV2<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"protocol_config"], bump)]
    pub protocol_config: Account<'info, ProtocolConfig>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = operator, space = 8 + CohortPolicyV2::INIT_SPACE,
        seeds = [b"cohort_sp_v2", operator.key().as_ref(), config.cohort_id.as_ref()], bump)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(init, payer = operator, space = 8 + CohortEnrollment::INIT_SPACE,
        seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(init, payer = operator, space = 8 + CohortBonusPool::INIT_SPACE,
        seeds = [b"bonus_pool", policy.key().as_ref()], bump)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(init_if_needed, payer = operator, associated_token::mint = mint,
        associated_token::authority = bonus_pool, associated_token::token_program = token_program)]
    pub bonus_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
    #[account(init, payer = operator, space = 8 + SelfPacedSchedule::INIT_SPACE,
        seeds = [b"self_paced_schedule", policy.key().as_ref()], bump)]
    pub schedule: Account<'info, SelfPacedSchedule>,
}

#[derive(Accounts)]
#[instruction(config: CohortConfigV2)]
pub struct InitializeOpenCourseV2<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"protocol_config"], bump)]
    pub protocol_config: Account<'info, ProtocolConfig>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = operator, space = 8 + CohortPolicyV2::INIT_SPACE,
        seeds = [b"cohort_open_v2", operator.key().as_ref(), config.cohort_id.as_ref()], bump)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(init, payer = operator, space = 8 + CohortEnrollment::INIT_SPACE,
        seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(init, payer = operator, space = 8 + CohortBonusPool::INIT_SPACE,
        seeds = [b"bonus_pool", policy.key().as_ref()], bump)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(init_if_needed, payer = operator, associated_token::mint = mint,
        associated_token::authority = bonus_pool, associated_token::token_program = token_program)]
    pub bonus_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
    #[account(init, payer = operator, space = 8 + SelfPacedSchedule::INIT_SPACE,
        seeds = [b"self_paced_schedule", policy.key().as_ref()], bump)]
    pub schedule: Account<'info, SelfPacedSchedule>,
    #[account(init, payer = operator, space = 8 + FixedRewardPool::INIT_SPACE,
        seeds = [b"fixed_reward_pool", policy.key().as_ref()], bump)]
    pub reward_pool: Account<'info, FixedRewardPool>,
}

#[derive(Accounts)]
#[instruction(learner: Pubkey)]
pub struct GrantPermitV2<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(has_one = operator @ LockInError::UnauthorizedOperator)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(init, payer = operator, space = 8 + EnrollmentPermit::INIT_SPACE,
        seeds = [b"permit", policy.key().as_ref(), learner.as_ref()], bump)]
    pub permit: Account<'info, EnrollmentPermit>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OpenCommitmentV2<'info> {
    #[account(mut)]
    pub learner: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(seeds = [b"permit", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub permit: Account<'info, EnrollmentPermit>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    #[account(init, payer = learner, space = 8 + Commitment::INIT_SPACE,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    #[account(init, payer = learner, seeds = [b"vault", commitment.key().as_ref()], bump,
        token::mint = mint, token::authority = commitment)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OpenSelfPacedCommitmentV2<'info> {
    #[account(mut)]
    pub learner: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(seeds = [b"permit", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub permit: Account<'info, EnrollmentPermit>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    #[account(init, payer = learner, space = 8 + Commitment::INIT_SPACE,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    #[account(init, payer = learner, seeds = [b"vault", commitment.key().as_ref()], bump,
        token::mint = mint, token::authority = commitment)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    #[account(seeds = [b"self_paced_schedule", policy.key().as_ref()], bump, has_one = policy)]
    pub schedule: Account<'info, SelfPacedSchedule>,
}

#[derive(Accounts)]
pub struct OpenCourseCommitmentV2<'info> {
    #[account(mut)]
    pub learner: Signer<'info>,
    #[account(seeds = [b"cohort_open_v2", policy.operator.as_ref(), policy.config.cohort_id.as_ref()], bump)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    #[account(init, payer = learner, space = 8 + Commitment::INIT_SPACE,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    #[account(init, payer = learner, seeds = [b"vault", commitment.key().as_ref()], bump,
        token::mint = mint, token::authority = commitment)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    #[account(seeds = [b"self_paced_schedule", policy.key().as_ref()], bump, has_one = policy)]
    pub schedule: Account<'info, SelfPacedSchedule>,
    #[account(seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(associated_token::mint = mint, associated_token::authority = bonus_pool)]
    pub bonus_vault: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"fixed_reward_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub reward_pool: Account<'info, FixedRewardPool>,
    #[account(init, payer = learner, space = 8 + FixedRewardReceipt::INIT_SPACE,
        seeds = [b"fixed_reward_receipt", commitment.key().as_ref()], bump)]
    pub reward_receipt: Account<'info, FixedRewardReceipt>,
}

#[derive(Accounts)]
pub struct ExtendSelfPacedCommitmentV2<'info> {
    #[account(mut)]
    pub learner: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(seeds = [b"self_paced_schedule", policy.key().as_ref()], bump, has_one = policy)]
    pub schedule: Account<'info, SelfPacedSchedule>,
    #[account(mut, has_one = policy, has_one = learner,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    #[account(init, payer = learner, space = 8 + CommitmentExtension::INIT_SPACE,
        seeds = [b"commitment_extension", commitment.key().as_ref()], bump)]
    pub extension: Account<'info, CommitmentExtension>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct LearnerActionV2<'info> {
    pub learner: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, has_one = policy, has_one = learner)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct RecordPassV2<'info> {
    #[account(address = policy.config.verifier @ LockInError::UnauthorizedVerifier)]
    pub verifier: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
    #[account(mut, seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
}

#[derive(Accounts)]
pub struct VerifierActionV2<'info> {
    #[account(address = policy.config.verifier @ LockInError::UnauthorizedVerifier)]
    pub verifier: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct ReviewerActionV2<'info> {
    #[account(address = policy.config.appeal_reviewer @ LockInError::UnauthorizedReviewer)]
    pub reviewer: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
    #[account(mut, seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
}

#[derive(Accounts)]
pub struct CommitmentActionV2<'info> {
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct OperatorActionV2<'info> {
    pub operator: Signer<'info>,
    #[account(has_one = operator @ LockInError::UnauthorizedOperator)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, has_one = policy)]
    pub commitment: Account<'info, Commitment>,
}

#[derive(Accounts)]
pub struct SetEnrollmentPausedV2<'info> {
    pub operator: Signer<'info>,
    #[account(has_one = operator @ LockInError::UnauthorizedOperator)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
}

#[derive(Accounts)]
pub struct SettleCommitmentV2<'info> {
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(mut, has_one = policy, has_one = learner,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    /// CHECK: The commitment binds the wallet, and learner_token must be its ATA.
    pub learner: UncheckedAccount<'info>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"vault", commitment.key().as_ref()], bump,
        token::mint = mint, token::authority = commitment)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = bonus_pool)]
    pub bonus_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SettleFixedRewardV2<'info> {
    #[account(seeds = [b"cohort_open_v2", policy.operator.as_ref(), policy.config.cohort_id.as_ref()], bump)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(has_one = policy, has_one = learner,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    #[account(seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = bonus_pool)]
    pub bonus_vault: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"fixed_reward_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub reward_pool: Account<'info, FixedRewardPool>,
    #[account(mut, seeds = [b"fixed_reward_receipt", commitment.key().as_ref()], bump,
        has_one = commitment)]
    pub reward_receipt: Account<'info, FixedRewardReceipt>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    /// CHECK: The commitment binds the wallet, and learner_token must be its ATA.
    pub learner: UncheckedAccount<'info>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct FinalizeBonusPoolV2<'info> {
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(mut, seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
}

#[derive(Accounts)]
pub struct ClaimBonusV2<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(has_one = policy, has_one = learner,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    /// CHECK: The commitment binds the wallet, and learner_token must be its ATA.
    pub learner: UncheckedAccount<'info>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = learner)]
    pub learner_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = bonus_pool)]
    pub bonus_vault: Account<'info, TokenAccount>,
    #[account(init, payer = payer, space = 8 + BonusClaim::INIT_SPACE,
        seeds = [b"bonus_claim", bonus_pool.key().as_ref(), commitment.key().as_ref()], bump)]
    pub bonus_claim: Account<'info, BonusClaim>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseBonusPoolV2<'info> {
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"bonus_pool", policy.key().as_ref()], bump, has_one = policy)]
    pub bonus_pool: Account<'info, CohortBonusPool>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = bonus_pool)]
    pub bonus_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    #[account(mut)]
    pub reserve_token: Option<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub fee_token: Option<Account<'info, TokenAccount>>,
}
