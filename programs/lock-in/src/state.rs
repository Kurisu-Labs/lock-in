use crate::LockInError;
use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct CohortConfig {
    pub cohort_id: [u8; 16],
    pub principal: u64,
    pub slash_bps: u16,
    pub slash_destination: Pubkey,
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
}

#[account]
#[derive(InitSpace)]
pub struct CohortPolicy {
    pub operator: Pubkey,
    pub mint: Pubkey,
    pub token_program: Pubkey,
    pub config: CohortConfig,
}

#[account]
#[derive(InitSpace)]
pub struct CohortEnrollment {
    pub count: u32,
    pub paused: bool,
}

#[account]
#[derive(InitSpace)]
pub struct EnrollmentPermit {
    pub policy: Pubkey,
    pub learner: Pubkey,
}

#[account]
#[derive(InitSpace)]
pub struct SelfPacedSchedule {
    pub policy: Pubkey,
    pub course_duration_seconds: i64,
    pub extension_seconds: i64,
}

impl SelfPacedSchedule {
    pub(crate) fn validate(
        &self,
        enrollment_closes_at: i64,
        course_deadline_at: i64,
    ) -> Result<()> {
        require!(
            self.course_duration_seconds > 0 && self.extension_seconds > 0,
            LockInError::InvalidPolicy
        );
        let latest_cutoff = deadline(self.cutoff(enrollment_closes_at)?, self.extension_seconds)?;
        require!(
            latest_cutoff <= course_deadline_at,
            LockInError::InvalidPolicy
        );
        Ok(())
    }

    pub(crate) fn cutoff(&self, locked_at: i64) -> Result<i64> {
        deadline(locked_at, self.course_duration_seconds)
    }
}

#[account]
#[derive(InitSpace)]
pub struct CommitmentExtension {
    pub commitment: Pubkey,
    pub used_at: i64,
}

#[account]
#[derive(InitSpace)]
pub struct Commitment {
    pub policy: Pubkey,
    pub learner: Pubkey,
    pub principal: u64,
    pub state: CommitmentState,
    pub outcome: Option<Outcome>,
    pub funds: Option<FinalFunds>,
    pub locked_at: i64,
    pub cutoff_at: i64,
    pub review_due_at: i64,
    pub finalized_at: Option<i64>,
    pub settled_at: Option<i64>,
    pub withdrawn_at: Option<i64>,
    pub appeal_closes_at: Option<i64>,
    pub appeal_review_due_at: Option<i64>,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum CommitmentState {
    Active,
    ProvisionalFail,
    Appealed,
    Final,
    Settled,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum Outcome {
    Pass,
    Fail,
    Cancelled,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct FinalFunds {
    pub refund: u64,
    pub slash: u64,
}

impl Commitment {
    pub(crate) fn extend(
        &mut self,
        now: i64,
        extension_seconds: i64,
        course_deadline_at: i64,
        review_seconds: i64,
    ) -> Result<()> {
        require!(
            self.state == CommitmentState::Active,
            LockInError::CommitmentNotActive
        );
        require!(
            self.withdrawn_at.is_none() && now < self.cutoff_at,
            LockInError::ExtensionClosed
        );
        let cutoff_at = deadline(self.cutoff_at, extension_seconds)?;
        require!(cutoff_at <= course_deadline_at, LockInError::InvalidPolicy);
        self.review_due_at = deadline(cutoff_at, review_seconds)?;
        self.cutoff_at = cutoff_at;
        Ok(())
    }

    pub(crate) fn withdraw(&mut self, now: i64, review_seconds: i64) -> Result<()> {
        require!(
            self.state == CommitmentState::Active,
            LockInError::CommitmentNotActive
        );
        require!(
            self.withdrawn_at.is_none() && now < self.cutoff_at,
            LockInError::WithdrawalClosed
        );
        self.review_due_at = deadline(now, review_seconds)?;
        self.cutoff_at = now;
        self.withdrawn_at = Some(now);
        Ok(())
    }

    pub(crate) fn record_pass(&mut self, received_at: i64, now: i64) -> Result<()> {
        require!(
            self.state == CommitmentState::Active,
            LockInError::CommitmentNotActive
        );
        require!(now < self.review_due_at, LockInError::ReviewExpired);
        require!(
            received_at >= self.locked_at && received_at < self.cutoff_at && received_at <= now,
            LockInError::InvalidSubmissionTime
        );
        self.finalize(now, Outcome::Pass, 0)
    }

    pub(crate) fn provisional_fail(&mut self, now: i64, appeal_seconds: i64) -> Result<()> {
        require!(
            self.state == CommitmentState::Active,
            LockInError::CommitmentNotActive
        );
        require!(now >= self.cutoff_at, LockInError::CutoffPending);
        require!(now < self.review_due_at, LockInError::ReviewExpired);
        self.appeal_closes_at = Some(deadline(now, appeal_seconds)?);
        self.state = CommitmentState::ProvisionalFail;
        Ok(())
    }

    pub(crate) fn appeal(&mut self, now: i64, review_seconds: i64) -> Result<()> {
        require!(
            self.state == CommitmentState::ProvisionalFail,
            LockInError::WrongCommitmentState
        );
        require!(
            now < self
                .appeal_closes_at
                .ok_or(LockInError::WrongCommitmentState)?,
            LockInError::AppealExpired
        );
        self.appeal_review_due_at = Some(deadline(now, review_seconds)?);
        self.state = CommitmentState::Appealed;
        Ok(())
    }

    pub(crate) fn finalize_unappealed(&mut self, now: i64, slash_bps: u16) -> Result<()> {
        require!(
            self.state == CommitmentState::ProvisionalFail,
            LockInError::WrongCommitmentState
        );
        require!(
            now >= self
                .appeal_closes_at
                .ok_or(LockInError::WrongCommitmentState)?,
            LockInError::WindowStillOpen
        );
        self.finalize(now, Outcome::Fail, slash_bps)
    }

    pub(crate) fn resolve_appeal(
        &mut self,
        now: i64,
        outcome: Outcome,
        slash_bps: u16,
    ) -> Result<()> {
        require!(
            self.state == CommitmentState::Appealed,
            LockInError::WrongCommitmentState
        );
        require!(
            now < self
                .appeal_review_due_at
                .ok_or(LockInError::WrongCommitmentState)?,
            LockInError::AppealExpired
        );
        self.finalize(now, outcome, slash_bps)
    }

    pub(crate) fn cancel_timed_out(&mut self, now: i64) -> Result<()> {
        let due = match self.state {
            CommitmentState::Active => self.review_due_at,
            CommitmentState::Appealed => self
                .appeal_review_due_at
                .ok_or(LockInError::WrongCommitmentState)?,
            _ => return err!(LockInError::WrongCommitmentState),
        };
        require!(now >= due, LockInError::WindowStillOpen);
        self.finalize(now, Outcome::Cancelled, 0)
    }

    pub(crate) fn cancel_incident(&mut self, now: i64) -> Result<()> {
        require!(
            matches!(
                self.state,
                CommitmentState::Active
                    | CommitmentState::ProvisionalFail
                    | CommitmentState::Appealed
            ),
            LockInError::WrongCommitmentState
        );
        self.finalize(now, Outcome::Cancelled, 0)
    }

    fn finalize(&mut self, now: i64, outcome: Outcome, slash_bps: u16) -> Result<()> {
        let slash = if outcome == Outcome::Fail {
            u64::try_from(u128::from(self.principal) * u128::from(slash_bps) / 10_000)
                .map_err(|_| error!(LockInError::InvalidPolicy))?
        } else {
            0
        };
        let refund = self
            .principal
            .checked_sub(slash)
            .ok_or(LockInError::InvalidPolicy)?;
        self.state = CommitmentState::Final;
        self.outcome = Some(outcome);
        self.funds = Some(FinalFunds { refund, slash });
        self.finalized_at = Some(now);
        Ok(())
    }
}

pub(crate) fn deadline(start: i64, seconds: i64) -> Result<i64> {
    start
        .checked_add(seconds)
        .ok_or_else(|| error!(LockInError::InvalidPolicy))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn commitment() -> Commitment {
        Commitment {
            policy: Pubkey::default(),
            learner: Pubkey::default(),
            principal: 21,
            state: CommitmentState::Active,
            outcome: None,
            funds: None,
            locked_at: 10,
            cutoff_at: 20,
            review_due_at: 30,
            finalized_at: None,
            settled_at: None,
            withdrawn_at: None,
            appeal_closes_at: None,
            appeal_review_due_at: None,
        }
    }

    #[test]
    fn schedule_uses_the_lock_time_and_requires_room_for_the_full_extension() {
        let schedule = SelfPacedSchedule {
            policy: Pubkey::default(),
            course_duration_seconds: 10,
            extension_seconds: 5,
        };
        schedule.validate(20, 35).unwrap();
        assert!(schedule.validate(20, 34).is_err());
        assert!(schedule.validate(i64::MAX - 7, i64::MAX).is_err());
        assert_eq!(schedule.cutoff(10).unwrap(), 20);
        assert_eq!(schedule.cutoff(19).unwrap(), 29);
        let invalid = SelfPacedSchedule {
            extension_seconds: 0,
            ..schedule
        };
        assert!(invalid.validate(20, 35).is_err());
    }

    #[test]
    fn extension_moves_both_deadlines_only_while_the_commitment_is_active() {
        let mut value = commitment();
        assert!(value.extend(20, 5, 30, 10).is_err());
        assert!(value.extend(19, 5, 24, 10).is_err());
        assert!(value.extend(19, 5, 30, i64::MAX).is_err());
        assert_eq!((value.cutoff_at, value.review_due_at), (20, 30));
        value.extend(19, 5, 30, 10).unwrap();
        assert_eq!((value.cutoff_at, value.review_due_at), (25, 35));
        assert!(value.provisional_fail(20, 10).is_err());
        value.record_pass(24, 34).unwrap();
        assert!(value.extend(24, 5, 30, 10).is_err());
        assert_eq!(value.funds.unwrap().refund, 21);

        let mut value = commitment();
        value.withdraw(15, 10).unwrap();
        assert!(value.extend(14, 5, 30, 10).is_err());
    }

    #[test]
    fn withdrawal_moves_cutoff_once() {
        let mut value = commitment();
        assert!(value.withdraw(20, 10).is_err());
        value.withdraw(15, 10).unwrap();
        assert!(value.withdraw(16, 10).is_err());
        assert_eq!((value.cutoff_at, value.review_due_at), (15, 25));
        assert!(value.record_pass(15, 16).is_err());
        value.record_pass(14, 24).unwrap();
        assert_eq!(value.funds.unwrap().refund, 21);
    }

    #[test]
    fn fail_rounds_down_and_appeal_must_precede_deadline() {
        let mut value = commitment();
        assert!(value.provisional_fail(19, 10).is_err());
        assert!(value.provisional_fail(30, 10).is_err());
        value.provisional_fail(20, 10).unwrap();
        assert!(value.finalize_unappealed(29, 5000).is_err());
        assert!(value.appeal(30, 10).is_err());
        value.finalize_unappealed(30, 5000).unwrap();
        let funds = value.funds.unwrap();
        assert_eq!((funds.refund, funds.slash), (11, 10));
    }

    #[test]
    fn appeal_and_initial_review_timeouts_refund_the_full_principal() {
        let mut value = commitment();
        assert!(value.cancel_timed_out(29).is_err());
        assert!(value.record_pass(19, 30).is_err());
        value.cancel_timed_out(30).unwrap();
        assert_eq!(value.funds.unwrap().refund, 21);

        let mut value = commitment();
        value.provisional_fail(20, 10).unwrap();
        value.appeal(29, 10).unwrap();
        assert!(value.cancel_timed_out(38).is_err());
        assert!(value.resolve_appeal(39, Outcome::Pass, 5000).is_err());
        value.cancel_timed_out(39).unwrap();
        assert_eq!(value.funds.unwrap().refund, 21);
    }

    #[test]
    fn reviewer_can_overturn_and_operator_cannot_cancel_a_final_result() {
        let mut value = commitment();
        value.provisional_fail(20, 10).unwrap();
        value.appeal(29, 10).unwrap();
        value.resolve_appeal(38, Outcome::Pass, 5000).unwrap();
        assert!(value.cancel_incident(39).is_err());
        assert_eq!(value.funds.unwrap().slash, 0);
    }
}
