use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{Mint, Token, TokenAccount},
};

use crate::{
    CohortBonusPool, CohortConfigV2, CohortEnrollment, CohortPolicyV2, Commitment,
    EnrollmentPermit, LockInError, ProtocolConfig,
};

#[account]
#[derive(InitSpace)]
pub struct HybridOffer {
    pub policy: Pubkey,
    pub creator: Pubkey,
    pub sponsor: Pubkey,
    pub price: u64,
    pub cashback: u64,
    pub unused_cashback_reclaimed: bool,
}

#[account]
#[derive(InitSpace)]
pub struct HybridReceipt {
    pub commitment: Pubkey,
    pub settled_at: Option<i64>,
}

#[derive(Accounts)]
#[instruction(config: CohortConfigV2)]
pub struct InitializeHybridCohortV2<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"protocol_config"], bump)]
    pub protocol_config: Account<'info, ProtocolConfig>,
    pub mint: Box<Account<'info, Mint>>,
    #[account(init, payer = operator, space = 8 + CohortPolicyV2::INIT_SPACE,
        seeds = [b"cohort_hybrid_v2", operator.key().as_ref(), config.cohort_id.as_ref()], bump)]
    pub policy: Box<Account<'info, CohortPolicyV2>>,
    #[account(init, payer = operator, space = 8 + CohortEnrollment::INIT_SPACE,
        seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(init, payer = operator, space = 8 + CohortBonusPool::INIT_SPACE,
        seeds = [b"bonus_pool", policy.key().as_ref()], bump)]
    pub bonus_pool: Box<Account<'info, CohortBonusPool>>,
    #[account(init_if_needed, payer = operator, associated_token::mint = mint,
        associated_token::authority = bonus_pool, associated_token::token_program = token_program)]
    pub bonus_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
    #[account(init, payer = operator, space = 8 + HybridOffer::INIT_SPACE,
        seeds = [b"hybrid_offer", policy.key().as_ref()], bump)]
    pub offer: Box<Account<'info, HybridOffer>>,
    #[account(init, payer = operator, seeds = [b"hybrid_purchase_vault", offer.key().as_ref()], bump,
        token::mint = mint, token::authority = offer)]
    pub purchase_vault: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = operator, seeds = [b"hybrid_cashback_vault", offer.key().as_ref()], bump,
        token::mint = mint, token::authority = offer)]
    pub cashback_vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: The operator sets the immutable payment recipient. Its token authority is checked at settlement.
    pub creator: UncheckedAccount<'info>,
    pub sponsor: Signer<'info>,
    #[account(mut, token::mint = mint, token::authority = sponsor)]
    pub sponsor_token: Box<Account<'info, TokenAccount>>,
}

#[derive(Accounts)]
pub struct OpenHybridCommitmentV2<'info> {
    #[account(mut)]
    pub learner: Signer<'info>,
    #[account(seeds = [b"cohort_hybrid_v2", policy.operator.as_ref(), policy.config.cohort_id.as_ref()], bump)]
    pub policy: Box<Account<'info, CohortPolicyV2>>,
    #[account(mut, seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(seeds = [b"permit", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub permit: Account<'info, EnrollmentPermit>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = learner)]
    pub learner_token: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = learner, space = 8 + Commitment::INIT_SPACE,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Box<Account<'info, Commitment>>,
    #[account(init, payer = learner, seeds = [b"vault", commitment.key().as_ref()], bump,
        token::mint = mint, token::authority = commitment)]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    #[account(seeds = [b"hybrid_offer", policy.key().as_ref()], bump, has_one = policy)]
    pub offer: Account<'info, HybridOffer>,
    #[account(mut, seeds = [b"hybrid_purchase_vault", offer.key().as_ref()], bump,
        token::mint = mint, token::authority = offer)]
    pub purchase_vault: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = learner, space = 8 + HybridReceipt::INIT_SPACE,
        seeds = [b"hybrid_receipt", commitment.key().as_ref()], bump)]
    pub receipt: Account<'info, HybridReceipt>,
}

#[derive(Accounts)]
pub struct SettleHybridPaymentV2<'info> {
    #[account(seeds = [b"cohort_hybrid_v2", policy.operator.as_ref(), policy.config.cohort_id.as_ref()], bump)]
    pub policy: Box<Account<'info, CohortPolicyV2>>,
    #[account(has_one = policy, has_one = learner,
        seeds = [b"commitment", policy.key().as_ref(), learner.key().as_ref()], bump)]
    pub commitment: Account<'info, Commitment>,
    #[account(seeds = [b"hybrid_offer", policy.key().as_ref()], bump, has_one = policy)]
    pub offer: Account<'info, HybridOffer>,
    #[account(mut, seeds = [b"hybrid_receipt", commitment.key().as_ref()], bump, has_one = commitment)]
    pub receipt: Account<'info, HybridReceipt>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"hybrid_purchase_vault", offer.key().as_ref()], bump,
        token::mint = mint, token::authority = offer)]
    pub purchase_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"hybrid_cashback_vault", offer.key().as_ref()], bump,
        token::mint = mint, token::authority = offer)]
    pub cashback_vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: The commitment binds the wallet and learner_token must be its ATA.
    pub learner: UncheckedAccount<'info>,
    #[account(mut, dup, associated_token::mint = mint, associated_token::authority = learner)]
    pub learner_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, dup, associated_token::mint = mint, associated_token::authority = offer.creator)]
    pub creator_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, dup, associated_token::mint = mint, associated_token::authority = offer.sponsor)]
    pub sponsor_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ReclaimUnusedHybridCashbackV2<'info> {
    #[account(seeds = [b"cohort_hybrid_v2", policy.operator.as_ref(), policy.config.cohort_id.as_ref()], bump)]
    pub policy: Account<'info, CohortPolicyV2>,
    #[account(seeds = [b"enrollment", policy.key().as_ref()], bump)]
    pub enrollment: Account<'info, CohortEnrollment>,
    #[account(mut, seeds = [b"hybrid_offer", policy.key().as_ref()], bump, has_one = policy)]
    pub offer: Account<'info, HybridOffer>,
    #[account(address = policy.mint @ LockInError::WrongMint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"hybrid_cashback_vault", offer.key().as_ref()], bump,
        token::mint = mint, token::authority = offer)]
    pub cashback_vault: Account<'info, TokenAccount>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = offer.sponsor)]
    pub sponsor_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}
