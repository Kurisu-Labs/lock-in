#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capped_pro_rata_split_preserves_the_entire_pool() {
        let mut pool = CohortBonusPool::default();
        pool.passing_stake_total = 40_000_000;
        pool.slash_recorded = 10_000_000;
        pool.settled_count = 3;
        pool.finalize(100, 100, 3, 0, 180).unwrap();
        let bonus = pool.pay_bonus(101, 20_000_000, 2_000).unwrap();
        assert_eq!(bonus, 4_000_000);
        assert_eq!(pool.pay_bonus(102, 20_000_000, 2_000).unwrap(), bonus);
        assert!(pool.close_distribution(279).is_err());
        assert_eq!(pool.close_distribution(280).unwrap(), (0, 2_000_000));
        assert!(pool.close_distribution(281).is_err());
    }

    #[test]
    fn pool_waits_for_enrollment_and_every_settlement() {
        let mut pool = CohortBonusPool::default();
        pool.settled_count = 1;
        assert!(pool.finalize(99, 100, 1, 0, 180).is_err());
        assert!(pool.finalize(400, 100, 2, 0, 180).is_err());
        pool.note_settlement(10_000_000).unwrap();
        pool.finalize(401, 100, 2, 0, 180).unwrap();
        assert_eq!(pool.bonus_budget, 10_000_000);
        assert!(pool.finalize(402, 100, 2, 0, 180).is_err());
        assert!(pool.note_settlement(1).is_err());
    }

    #[test]
    fn empty_and_all_fail_pools_can_close_immediately() {
        let mut empty = CohortBonusPool::default();
        empty.finalize(100, 100, 0, 0, 180).unwrap();
        assert_eq!(empty.close_distribution(100).unwrap(), (0, 0));
        let mut all_fail = CohortBonusPool::default();
        all_fail.note_settlement(11).unwrap();
        all_fail.finalize(100, 100, 1, 1_000, 180).unwrap();
        assert_eq!(all_fail.close_distribution(100).unwrap(), (1, 10));
    }

    #[test]
    fn claim_has_an_exclusive_deadline_and_floors_the_amount() {
        let mut pool = CohortBonusPool::default();
        pool.passing_stake_total = 9;
        pool.slash_recorded = 7;
        pool.settled_count = 3;
        pool.finalize(100, 100, 3, 0, 10).unwrap();
        assert_eq!(pool.pay_bonus(109, 4, 10_000).unwrap(), 3);
        assert!(pool.pay_bonus(110, 5, 10_000).is_err());
        assert_eq!(pool.close_distribution(110).unwrap(), (0, 4));
    }
}
use anchor_lang::prelude::*;

use crate::LockInError;

const BPS: u16 = 10_000;

#[account]
#[derive(InitSpace)]
pub struct ProtocolConfig {
    pub authority: Pubkey,
    pub max_slash_bps: u16,
}

impl ProtocolConfig {
    pub(crate) fn set_cap(&mut self, max_slash_bps: u16) -> Result<()> {
        require!(max_slash_bps < BPS, LockInError::SlashCapExceeded);
        self.max_slash_bps = max_slash_bps;
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct CohortConfigV2 {
    pub cohort_id: [u8; 16],
    pub principal: u64,
    pub slash_bps: u16,
    pub enrollment_opens_at: i64,
    pub enrollment_closes_at: i64,
    pub course_deadline_at: i64,
    pub review_seconds: i64,
    pub appeal_seconds: i64,
    pub appeal_review_seconds: i64,
    pub enrollment_cap: u32,
    #[max_len(64)]
    pub rubric_version: String,
    pub verifier: Pubkey,
    pub appeal_reviewer: Pubkey,
    pub reserve: Pubkey,
    pub fee_destination: Option<Pubkey>,
    pub protocol_fee_bps: u16,
    pub bonus_cap_bps: u16,
    pub pool_finalize_deadline_at: i64,
    pub claim_duration_seconds: i64,
}

impl CohortConfigV2 {
    pub(crate) fn validate(
        &self,
        operator: Pubkey,
        protocol: &ProtocolConfig,
        open_course: bool,
    ) -> Result<()> {
        require!(
            self.slash_bps <= protocol.max_slash_bps && protocol.max_slash_bps < BPS,
            LockInError::SlashCapExceeded
        );
        require_keys_neq!(operator, protocol.authority, LockInError::InvalidPoolRoles);
        let roles = [operator, self.verifier, self.appeal_reviewer, self.reserve];
        for (index, role) in roles.iter().enumerate() {
            require!(
                *role != Pubkey::default() && !roles[..index].contains(role),
                LockInError::InvalidPoolRoles
            );
        }
        if self.protocol_fee_bps > 0 {
            let fee = self
                .fee_destination
                .ok_or(LockInError::InvalidPoolDestination)?;
            require!(
                fee != self.reserve && fee != Pubkey::default(),
                LockInError::InvalidPoolDestination
            );
        }
        require!(
            self.principal > 0
                && self.review_seconds > 0
                && self.appeal_seconds > 0
                && self.appeal_review_seconds > 0
                && !self.rubric_version.is_empty()
                && self.rubric_version.len() <= 64
                && self.protocol_fee_bps <= BPS
                && self.bonus_cap_bps <= BPS,
            LockInError::InvalidPolicy
        );
        if open_course {
            require!(
                self.principal >= 10 && self.protocol_fee_bps == 0 && self.bonus_cap_bps == 0,
                LockInError::InvalidPolicy
            );
            return Ok(());
        }
        require!(
            self.enrollment_cap > 0
                && self
                    .principal
                    .checked_mul(u64::from(self.enrollment_cap))
                    .is_some()
                && self.enrollment_opens_at < self.enrollment_closes_at
                && self.enrollment_closes_at <= self.course_deadline_at
                && self.claim_duration_seconds > 0,
            LockInError::InvalidPolicy
        );
        let latest_review_end = self
            .course_deadline_at
            .checked_add(self.review_seconds)
            .and_then(|due| due.checked_add(self.appeal_seconds))
            .and_then(|due| due.checked_add(self.appeal_review_seconds))
            .ok_or(LockInError::InvalidPolicy)?;
        require!(
            self.pool_finalize_deadline_at >= latest_review_end,
            LockInError::InvalidPolicy
        );
        require!(
            self.pool_finalize_deadline_at
                .checked_add(self.claim_duration_seconds)
                .is_some(),
            LockInError::InvalidPolicy
        );
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct CohortPolicyV2 {
    pub operator: Pubkey,
    pub mint: Pubkey,
    pub token_program: Pubkey,
    pub max_slash_bps: u16,
    pub config: CohortConfigV2,
}

#[account]
#[derive(Default, InitSpace)]
pub struct CohortBonusPool {
    pub policy: Pubkey,
    pub status: BonusPoolStatus,
    pub settled_count: u32,
    pub passing_stake_total: u64,
    pub slash_recorded: u64,
    pub fee_amount: u64,
    pub bonus_budget: u64,
    pub bonus_paid: u64,
    pub snapshot_at: i64,
    pub claim_deadline_at: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Default, InitSpace)]
pub enum BonusPoolStatus {
    #[default]
    Open,
    Finalized,
    Closed,
}

#[account]
#[derive(InitSpace)]
pub struct BonusClaim {
    pub pool: Pubkey,
    pub commitment: Pubkey,
    pub amount: u64,
    pub claimed_at: i64,
}

#[account]
#[derive(InitSpace)]
pub struct FixedRewardPool {
    pub policy: Pubkey,
    pub reserved: u64,
}

#[account]
#[derive(InitSpace)]
pub struct FixedRewardReceipt {
    pub commitment: Pubkey,
    pub amount: u64,
    pub settled_at: Option<i64>,
}

#[event]
pub struct IncidentCancelledV2 {
    pub policy: Pubkey,
    pub commitment: Pubkey,
    pub reason_hash: [u8; 32],
}

impl CohortBonusPool {
    pub(crate) fn note_pass(&mut self, stake: u64) -> Result<()> {
        require!(
            self.status == BonusPoolStatus::Open,
            LockInError::PoolNotOpen
        );
        self.passing_stake_total = self
            .passing_stake_total
            .checked_add(stake)
            .ok_or(LockInError::PoolAccounting)?;
        Ok(())
    }

    pub(crate) fn note_settlement(&mut self, slash: u64) -> Result<()> {
        require!(
            self.status == BonusPoolStatus::Open,
            LockInError::PoolNotOpen
        );
        self.settled_count = self
            .settled_count
            .checked_add(1)
            .ok_or(LockInError::PoolAccounting)?;
        self.slash_recorded = self
            .slash_recorded
            .checked_add(slash)
            .ok_or(LockInError::PoolAccounting)?;
        Ok(())
    }

    pub(crate) fn finalize(
        &mut self,
        now: i64,
        enrollment_closes_at: i64,
        enrolled_count: u32,
        fee_bps: u16,
        claim_duration_seconds: i64,
    ) -> Result<()> {
        require!(
            self.status == BonusPoolStatus::Open,
            LockInError::PoolNotOpen
        );
        require!(
            now >= enrollment_closes_at && self.settled_count == enrolled_count,
            LockInError::PoolNotReady
        );
        self.fee_amount = mul_div(self.slash_recorded, u64::from(fee_bps), u64::from(BPS))?;
        self.bonus_budget = self
            .slash_recorded
            .checked_sub(self.fee_amount)
            .ok_or(LockInError::PoolAccounting)?;
        self.claim_deadline_at = now
            .checked_add(claim_duration_seconds)
            .ok_or(LockInError::InvalidPolicy)?;
        self.snapshot_at = now;
        self.status = BonusPoolStatus::Finalized;
        Ok(())
    }

    pub(crate) fn pay_bonus(&mut self, now: i64, stake: u64, cap_bps: u16) -> Result<u64> {
        require!(
            self.status == BonusPoolStatus::Finalized,
            LockInError::PoolNotFinalized
        );
        require!(now < self.claim_deadline_at, LockInError::BonusClaimExpired);
        require!(
            stake > 0 && stake <= self.passing_stake_total,
            LockInError::NoBonusAvailable
        );
        let share = mul_div(self.bonus_budget, stake, self.passing_stake_total)?;
        let cap = mul_div(stake, u64::from(cap_bps), u64::from(BPS))?;
        let bonus = share.min(cap);
        require!(bonus > 0, LockInError::NoBonusAvailable);
        let total_paid = self
            .bonus_paid
            .checked_add(bonus)
            .ok_or(LockInError::PoolAccounting)?;
        require!(total_paid <= self.bonus_budget, LockInError::PoolAccounting);
        self.bonus_paid = total_paid;
        Ok(bonus)
    }

    pub(crate) fn close_distribution(&mut self, now: i64) -> Result<(u64, u64)> {
        require!(
            self.status == BonusPoolStatus::Finalized,
            LockInError::PoolNotFinalized
        );
        require!(
            now >= self.claim_deadline_at
                || self.passing_stake_total == 0
                || self.bonus_budget == 0,
            LockInError::BonusClaimWindowOpen
        );
        let reserve = self
            .bonus_budget
            .checked_sub(self.bonus_paid)
            .ok_or(LockInError::PoolAccounting)?;
        self.status = BonusPoolStatus::Closed;
        Ok((self.fee_amount, reserve))
    }
}

fn mul_div(value: u64, multiplier: u64, divisor: u64) -> Result<u64> {
    let amount = (u128::from(value) * u128::from(multiplier))
        .checked_div(u128::from(divisor))
        .ok_or(LockInError::PoolAccounting)?;
    u64::try_from(amount).map_err(|_| error!(LockInError::PoolAccounting))
}
