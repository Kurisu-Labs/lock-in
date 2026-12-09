import type { components } from "./generated/phase-a";

const BPS_DENOMINATOR = BigInt(10_000);

export interface BonusPoolSnapshotInput {
  status: "OPEN" | "FINALIZED" | "CLOSED";
  bonusCapBps: number;
  protocolFeeBps: number;
  passingStakeTotal: bigint;
  slashRecorded: bigint;
  feeAmount: bigint;
  bonusBudget: bigint;
  bonusPaid: bigint;
  snapshotAt: number | null;
  claimDeadlineAt: number | null;
}

export interface BonusClaimSnapshotInput {
  address: string;
  amount: bigint;
  claimedAt: number;
}

export function computePoolDistribution(
  slashRecorded: bigint,
  protocolFeeBps: number,
): { feeAmount: bigint; bonusBudget: bigint } {
  const feeAmount = (slashRecorded * BigInt(protocolFeeBps)) / BPS_DENOMINATOR;
  const bonusBudget = slashRecorded - feeAmount;
  return { feeAmount, bonusBudget };
}

/**
 * Matches programs/lock-in/src/pool.rs (`pay_bonus`) bit-for-bit using floor integer arithmetic.
 */
export function computeLearnerBonusAmount(params: {
  bonusBudget: bigint;
  passingStakeTotal: bigint;
  principal: bigint;
  bonusCapBps: number;
}): bigint {
  const { bonusBudget, passingStakeTotal, principal, bonusCapBps } = params;
  if (bonusBudget <= BigInt(0) || passingStakeTotal <= BigInt(0) || principal <= BigInt(0)) {
    return BigInt(0);
  }
  const share = (bonusBudget * principal) / passingStakeTotal;
  const cap = (principal * BigInt(bonusCapBps)) / BPS_DENOMINATOR;
  return share < cap ? share : cap;
}

function toIsoSeconds(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function canFinalizeBonusPoolNow(params: {
  enrollmentClosesAt: string;
  bonusPool: components["schemas"]["CohortBonusPoolSummary"] | null | undefined;
  nowMs: number | null;
}): boolean {
  const { enrollmentClosesAt, bonusPool, nowMs } = params;
  if (bonusPool?.status !== "OPEN" || nowMs === null) {
    return false;
  }
  const closesAtMs = new Date(enrollmentClosesAt).getTime();
  if (Number.isNaN(closesAtMs) || nowMs < closesAtMs) {
    return false;
  }
  return bonusPool.settledCount === bonusPool.enrolledCount;
}

export function projectCommitmentBonus(params: {
  pool: BonusPoolSnapshotInput;
  commitmentState: "ACTIVE" | "PROVISIONAL_FAIL" | "APPEALED" | "FINAL" | "SETTLED";
  commitmentOutcome: "PASS" | "FAIL" | "CANCELLED" | null;
  principal: bigint;
  claimAddress: string;
  bonusClaim: BonusClaimSnapshotInput | null;
  chainNow: number;
}): components["schemas"]["CommitmentBonus"] {
  const {
    pool,
    commitmentState,
    commitmentOutcome,
    principal,
    claimAddress,
    bonusClaim,
    chainNow,
  } = params;

  const isPass = commitmentOutcome === "PASS";
  const isSettledPass = commitmentState === "SETTLED" && isPass;
  const isNonPassFinal =
    (commitmentState === "FINAL" || commitmentState === "SETTLED") && !isPass;
  const claimDeadlineIso =
    pool.claimDeadlineAt !== null ? toIsoSeconds(pool.claimDeadlineAt) : null;

  // Already confirmed on-chain via BonusClaim PDA.
  if (bonusClaim) {
    return {
      poolStatus: pool.status,
      claimStatus: "CLAIMED",
      eligible: true,
      claimableAmount: bonusClaim.amount.toString(),
      claimedAmount: bonusClaim.amount.toString(),
      claimedAt: toIsoSeconds(bonusClaim.claimedAt),
      claimAddress: bonusClaim.address,
      claimDeadlineAt: claimDeadlineIso,
      canClaimNow: false,
      requirementMessage: "Bonus payout confirmed on-chain.",
    };
  }

  // Non-passing final/settled commitments never qualify for the cohort bonus pool.
  if (isNonPassFinal) {
    return {
      poolStatus: pool.status,
      claimStatus: "NOT_ELIGIBLE",
      eligible: false,
      claimableAmount: pool.status === "OPEN" ? null : "0",
      claimedAmount: null,
      claimedAt: null,
      claimAddress,
      claimDeadlineAt: claimDeadlineIso,
      canClaimNow: false,
      requirementMessage: "Only settled passing commitments are eligible for cohort pool bonuses.",
    };
  }

  // Pool has not yet been frozen into a snapshot (waiting for enrollment close + all settlements).
  if (pool.status === "OPEN") {
    return {
      poolStatus: "OPEN",
      claimStatus: "PENDING_POOL_FINALIZATION",
      eligible: isPass,
      claimableAmount: null,
      claimedAmount: null,
      claimedAt: null,
      claimAddress,
      claimDeadlineAt: null,
      canClaimNow: false,
      requirementMessage: isPass
        ? "Waiting for enrollment to close and all cohort commitments to settle before bonus amounts are finalized."
        : "Bonus pool amounts are calculated after enrollment closes and all cohort commitments settle.",
    };
  }

  // Pool is FINALIZED or CLOSED: compute exact on-chain snapshot share.
  if (!isSettledPass) {
    return {
      poolStatus: pool.status,
      claimStatus: "NOT_ELIGIBLE",
      eligible: false,
      claimableAmount: "0",
      claimedAmount: null,
      claimedAt: null,
      claimAddress,
      claimDeadlineAt: claimDeadlineIso,
      canClaimNow: false,
      requirementMessage:
        "Principal settlement must complete with a PASS outcome to claim a cohort bonus.",
    };
  }

  const bonusAmount = computeLearnerBonusAmount({
    bonusBudget: pool.bonusBudget,
    passingStakeTotal: pool.passingStakeTotal,
    principal,
    bonusCapBps: pool.bonusCapBps,
  });

  if (bonusAmount === BigInt(0)) {
    return {
      poolStatus: pool.status,
      claimStatus: "ZERO_BONUS",
      eligible: true,
      claimableAmount: "0",
      claimedAmount: null,
      claimedAt: null,
      claimAddress,
      claimDeadlineAt: claimDeadlineIso,
      canClaimNow: false,
      requirementMessage:
        "Pool finalized with 0.00 Test USDC bonus available (no slashed funds or cap/rounding resulted in zero).",
    };
  }

  const deadlinePassed = pool.claimDeadlineAt !== null && chainNow >= pool.claimDeadlineAt;
  if (pool.status === "CLOSED" || deadlinePassed) {
    return {
      poolStatus: pool.status,
      claimStatus: "EXPIRED",
      eligible: true,
      claimableAmount: bonusAmount.toString(),
      claimedAmount: null,
      claimedAt: null,
      claimAddress,
      claimDeadlineAt: claimDeadlineIso,
      canClaimNow: false,
      requirementMessage:
        "The bonus claim window has closed. Unclaimed bonus funds return to the cohort reserve.",
    };
  }

  return {
    poolStatus: "FINALIZED",
    claimStatus: "CLAIMABLE",
    eligible: true,
    claimableAmount: bonusAmount.toString(),
    claimedAmount: null,
    claimedAt: null,
    claimAddress,
    claimDeadlineAt: claimDeadlineIso,
    canClaimNow: true,
    requirementMessage:
      "Bonus pool snapshot is finalized. Claim your bonus separately from your principal refund before the claim deadline.",
  };
}
