const ZERO = BigInt(0);

export interface SelfPacedPolicy {
  enrollmentOpensAt: number;
  enrollmentClosesAt: number;
  courseDurationSeconds: number;
  extensionSeconds: number;
  reviewSeconds: number;
  principal: bigint;
}

interface Evidence {
  idempotencyKey: string;
  evidence: string;
}

type Receipt = Readonly<Evidence & { receivedAt: number }>;

export type SelfPacedCommitment = Readonly<{
  learner: string;
  lockedAt: number;
  cutoffAt: number;
  reviewDueAt: number;
  extensionSeconds: number;
  reviewSeconds: number;
  extensionUsedAt: number | null;
  withdrawnAt: number | null;
  receipt: Receipt | null;
  state: "ACTIVE" | "FINAL" | "SETTLED";
  outcome: "PASS" | "CANCELLED" | null;
  principal: bigint;
  vaultBalance: bigint;
  refunded: bigint;
}>;

function deadline(start: number, duration: number): number {
  if (
    !Number.isSafeInteger(duration) ||
    duration <= 0 ||
    !Number.isSafeInteger(start + duration)
  ) {
    throw new Error("INVALID_POLICY_DURATION");
  }
  return start + duration;
}

function verifyLearner(commitment: SelfPacedCommitment, wallet: string) {
  if (wallet !== commitment.learner) throw new Error("WRONG_LEARNER");
}

function verifyTime(now: number, earliest: number) {
  if (!Number.isSafeInteger(now) || now < earliest)
    throw new Error("INVALID_TIME");
}

export function lockPrincipal(
  policy: SelfPacedPolicy,
  learner: string,
  now: number,
): SelfPacedCommitment {
  verifyTime(now, 0);
  if (
    !Number.isSafeInteger(policy.enrollmentOpensAt) ||
    !Number.isSafeInteger(policy.enrollmentClosesAt) ||
    policy.enrollmentOpensAt < 0 ||
    policy.enrollmentClosesAt <= policy.enrollmentOpensAt ||
    policy.principal <= ZERO
  ) {
    throw new Error("INVALID_POLICY");
  }
  if (now < policy.enrollmentOpensAt || now >= policy.enrollmentClosesAt) {
    throw new Error("ENROLLMENT_CLOSED");
  }
  if (!learner) throw new Error("MISSING_LEARNER");

  const cutoffAt = deadline(now, policy.courseDurationSeconds);
  const reviewDueAt = deadline(cutoffAt, policy.reviewSeconds);
  deadline(deadline(cutoffAt, policy.extensionSeconds), policy.reviewSeconds);
  return {
    learner,
    lockedAt: now,
    cutoffAt,
    reviewDueAt,
    extensionSeconds: policy.extensionSeconds,
    reviewSeconds: policy.reviewSeconds,
    extensionUsedAt: null,
    withdrawnAt: null,
    receipt: null,
    state: "ACTIVE",
    outcome: null,
    principal: policy.principal,
    vaultBalance: policy.principal,
    refunded: ZERO,
  };
}

export function extendDeadline(
  commitment: SelfPacedCommitment,
  wallet: string,
  now: number,
): SelfPacedCommitment {
  verifyLearner(commitment, wallet);
  verifyTime(now, commitment.lockedAt);
  if (
    commitment.state !== "ACTIVE" ||
    commitment.withdrawnAt !== null ||
    commitment.extensionUsedAt !== null ||
    now >= commitment.cutoffAt
  ) {
    throw new Error("EXTENSION_CLOSED");
  }
  const cutoffAt = deadline(commitment.cutoffAt, commitment.extensionSeconds);
  return {
    ...commitment,
    cutoffAt,
    reviewDueAt: deadline(cutoffAt, commitment.reviewSeconds),
    extensionUsedAt: now,
  };
}

export function withdraw(
  commitment: SelfPacedCommitment,
  wallet: string,
  now: number,
): SelfPacedCommitment {
  verifyLearner(commitment, wallet);
  verifyTime(now, commitment.lockedAt);
  if (
    commitment.state !== "ACTIVE" ||
    commitment.withdrawnAt !== null ||
    now >= commitment.cutoffAt
  ) {
    throw new Error("WITHDRAWAL_CLOSED");
  }
  return {
    ...commitment,
    cutoffAt: now,
    reviewDueAt: deadline(now, commitment.reviewSeconds),
    withdrawnAt: now,
  };
}

export function submitEvidence(
  commitment: SelfPacedCommitment,
  wallet: string,
  now: number,
  submission: Evidence,
): SelfPacedCommitment {
  verifyLearner(commitment, wallet);
  verifyTime(now, commitment.lockedAt);
  if (!submission.idempotencyKey.trim() || !submission.evidence.trim()) {
    throw new Error("INVALID_SUBMISSION");
  }
  const receipt = commitment.receipt;
  if (receipt?.idempotencyKey === submission.idempotencyKey) {
    if (receipt.evidence !== submission.evidence)
      throw new Error("IDEMPOTENCY_CONFLICT");
    return commitment;
  }
  if (
    commitment.state !== "ACTIVE" ||
    commitment.withdrawnAt !== null ||
    now >= commitment.cutoffAt
  ) {
    throw new Error("SUBMISSION_CLOSED");
  }
  if (receipt) throw new Error("ATTEMPT_LIMIT_REACHED");
  return { ...commitment, receipt: { ...submission, receivedAt: now } };
}

export function recordPass(
  commitment: SelfPacedCommitment,
  now: number,
): SelfPacedCommitment {
  verifyTime(now, commitment.lockedAt);
  if (commitment.state !== "ACTIVE") throw new Error("COMMITMENT_NOT_ACTIVE");
  if (now >= commitment.reviewDueAt) throw new Error("REVIEW_EXPIRED");
  if (
    !commitment.receipt ||
    commitment.receipt.receivedAt > now ||
    commitment.receipt.receivedAt >= commitment.cutoffAt
  ) {
    throw new Error("INVALID_SUBMISSION_TIME");
  }
  return { ...commitment, state: "FINAL", outcome: "PASS" };
}

export function cancelAfterReviewTimeout(
  commitment: SelfPacedCommitment,
  now: number,
): SelfPacedCommitment {
  verifyTime(now, commitment.lockedAt);
  if (commitment.state !== "ACTIVE") throw new Error("COMMITMENT_NOT_ACTIVE");
  if (now < commitment.reviewDueAt) throw new Error("REVIEW_STILL_OPEN");
  return { ...commitment, state: "FINAL", outcome: "CANCELLED" };
}

export function settlePrincipal(
  commitment: SelfPacedCommitment,
): SelfPacedCommitment {
  if (commitment.state !== "FINAL") throw new Error("COMMITMENT_NOT_FINAL");
  return {
    ...commitment,
    state: "SETTLED",
    vaultBalance: ZERO,
    refunded: commitment.vaultBalance,
  };
}
