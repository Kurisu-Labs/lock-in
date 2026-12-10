import { PublicKey } from "@solana/web3.js";
import { projectCommitmentBonus } from "../bonus-pool";
import type { components } from "../generated/phase-a";
import type { ServiceResult } from "./auth";
import type { ServerConfig } from "./config";
import { toRfc3339Seconds } from "./crypto";
import type { Queryable } from "./db";
import {
  type ChainClient,
  ChainUnavailableError,
  deriveBonusClaimPda,
  deriveBonusPoolPda,
} from "./solana";

export interface SubmissionSummaryRow {
  id: string;
  attempt: number;
  receivedAt: Date;
  retakeUnlockedAt: Date | null;
}

export interface PrivateLearningReader {
  getSubmissions(commitmentAddress: string): Promise<SubmissionSummaryRow[]>;
  getLatestDecisionReason(commitmentAddress: string): Promise<string | null>;
}

export class PostgresPrivateLearningReader implements PrivateLearningReader {
  constructor(private readonly db: Queryable) {}

  async getSubmissions(commitmentAddress: string): Promise<SubmissionSummaryRow[]> {
    const result = await this.db.query<{
      id: string;
      attempt: number;
      received_at: Date | string;
      retake_unlocked_at: Date | string | null;
    }>(
      `
      SELECT id, attempt, received_at, retake_unlocked_at
      FROM submissions
      WHERE commitment_address = $1
      ORDER BY attempt ASC
      `,
      [commitmentAddress],
    );
    return result.rows.map((row) => ({
      id: row.id,
      attempt: Number(row.attempt),
      receivedAt: new Date(row.received_at),
      retakeUnlockedAt: row.retake_unlocked_at ? new Date(row.retake_unlocked_at) : null,
    }));
  }

  async getLatestDecisionReason(commitmentAddress: string): Promise<string | null> {
    const result = await this.db.query<{ reason: string }>(
      `
      SELECT reason
      FROM review_decisions
      WHERE commitment_address = $1
        AND action IN (
          'RECORD_PASS',
          'RECORD_PROVISIONAL_FAIL',
          'RESOLVE_APPEAL',
          'CANCEL_INCIDENT'
        )
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [commitmentAddress],
    );
    return result.rows[0]?.reason ?? null;
  }
}

export async function getMyCommitmentProjection(
  chain: ChainClient,
  learningReader: PrivateLearningReader,
  wallet: string,
  config: ServerConfig,
  nowUnixOverride?: number,
): Promise<ServiceResult<components["schemas"]["MyCommitment"]>> {
  if (!config.cohortAddress) {
    return {
      ok: false,
      status: 404,
      code: "COHORT_NOT_FOUND",
      message: "No published cohort is configured.",
    };
  }

  try {
    const cohort = await chain.getCohort(config.cohortAddress);
    if (!cohort) {
      return {
        ok: false,
        status: 404,
        code: "COHORT_NOT_FOUND",
        message: "The configured cohort was not found on Solana Devnet.",
      };
    }

    const [{ hasPermit, commitment }, chainNow] = await Promise.all([
      chain.getPermitAndCommitment(config.cohortAddress, wallet, Boolean(cohort.openCourse)),
      nowUnixOverride !== undefined
        ? Promise.resolve(nowUnixOverride)
        : chain.getChainUnixTime(Boolean(cohort.selfPaced)),
    ]);

    if (!commitment) {
      const canEnroll =
        !cohort.enrollmentPaused &&
        (cohort.openCourse
          ? cohort.openCourse.canReserveBonus
          : hasPermit &&
            cohort.enrolledCount < cohort.enrollmentCap &&
            chainNow >= cohort.enrollmentOpensAt &&
            chainNow < cohort.enrollmentClosesAt);

      return {
        ok: true,
        status: 200,
        data: {
          wallet,
          canEnroll,
          commitment: null,
        },
      };
    }

    const shouldFetchBonusClaim =
      !cohort.openCourse &&
      cohort.policyVersion === "v2" &&
      Boolean(cohort.v2) &&
      cohort.v2?.bonusPool.status !== "OPEN" &&
      commitment.state === "SETTLED" &&
      commitment.outcome === "PASS" &&
      typeof chain.getBonusClaim === "function";

    if (cohort.selfPaced && !chain.getCommitmentExtension) {
      throw new ChainUnavailableError("Commitment extension state is unavailable.");
    }

    const [submissions, latestReason, bonusClaim, extensionReceipt, hybridReceipt, rewardReceipt] =
      await Promise.all([
        learningReader.getSubmissions(commitment.address),
        commitment.state === "ACTIVE"
          ? Promise.resolve(null)
          : learningReader.getLatestDecisionReason(commitment.address),
        shouldFetchBonusClaim && chain.getBonusClaim
          ? chain.getBonusClaim(cohort.cohortAddress, commitment.address)
          : Promise.resolve(null),
        cohort.selfPaced && chain.getCommitmentExtension
          ? chain.getCommitmentExtension(commitment.address)
          : Promise.resolve(null),
        cohort.hybrid && chain.getHybridReceipt
          ? chain.getHybridReceipt(commitment.address)
          : Promise.resolve(null),
        cohort.openCourse && chain.getFixedRewardReceipt
          ? chain.getFixedRewardReceipt(commitment.address)
          : Promise.resolve(null),
      ]);

    if (cohort.hybrid && !hybridReceipt) {
      throw new ChainUnavailableError("Hybrid payment receipt is unavailable.");
    }
    if (cohort.openCourse && rewardReceipt?.amount !== commitment.principal / BigInt(10)) {
      throw new ChainUnavailableError("Fixed reward receipt is unavailable or invalid.");
    }
    let fixedReward: components["schemas"]["Commitment"]["fixedReward"];
    if (rewardReceipt) {
      let status: NonNullable<typeof fixedReward>["status"] = "RESERVED";
      if (rewardReceipt.settledAt !== null) {
        if (commitment.state !== "SETTLED" || !commitment.outcome) {
          throw new ChainUnavailableError("Fixed reward settlement does not match the commitment.");
        }
        status = commitment.outcome === "PASS" ? "PAID" : "RELEASED";
      }
      fixedReward = { amount: rewardReceipt.amount.toString(), status };
    }

    const attemptsUsed = Math.min(2, submissions.length);
    const firstAttempt = submissions.find((item) => item.attempt === 1) ?? null;
    const isActiveBeforeCutoff =
      commitment.state === "ACTIVE" &&
      commitment.withdrawnAt === null &&
      chainNow < commitment.cutoffAt;
    const canSubmit =
      isActiveBeforeCutoff &&
      (attemptsUsed === 0 || (attemptsUsed === 1 && firstAttempt?.retakeUnlockedAt !== null));
    const extension = cohort.selfPaced
      ? {
          canExtend: isActiveBeforeCutoff && extensionReceipt === null,
          usedAt: extensionReceipt ? toRfc3339Seconds(extensionReceipt.usedAt) : null,
        }
      : undefined;

    const isFinalOrSettled = commitment.state === "FINAL" || commitment.state === "SETTLED";
    const funds: components["schemas"]["FinalFunds"] | null =
      isFinalOrSettled && commitment.funds
        ? {
            principal: commitment.principal.toString(),
            refund: commitment.funds.refund.toString(),
            slash: commitment.funds.slash.toString(),
          }
        : null;

    const finalizedAt =
      isFinalOrSettled && commitment.finalizedAt !== null
        ? toRfc3339Seconds(commitment.finalizedAt)
        : null;
    const settledAt =
      commitment.state === "SETTLED" && commitment.settledAt !== null
        ? toRfc3339Seconds(commitment.settledAt)
        : null;

    const reason =
      latestReason ??
      (commitment.state === "FINAL" && commitment.outcome === "CANCELLED"
        ? "The review window expired."
        : null);

    const bonus: components["schemas"]["CommitmentBonus"] | null =
      !cohort.openCourse && cohort.policyVersion === "v2" && cohort.v2
        ? projectCommitmentBonus({
            pool: {
              status: cohort.v2.bonusPool.status,
              bonusCapBps: cohort.v2.bonusCapBps,
              protocolFeeBps: cohort.v2.protocolFeeBps,
              passingStakeTotal: cohort.v2.bonusPool.passingStakeTotal,
              slashRecorded: cohort.v2.bonusPool.slashRecorded,
              feeAmount: cohort.v2.bonusPool.feeAmount,
              bonusBudget: cohort.v2.bonusPool.bonusBudget,
              bonusPaid: cohort.v2.bonusPool.bonusPaid,
              snapshotAt: cohort.v2.bonusPool.snapshotAt,
              claimDeadlineAt: cohort.v2.bonusPool.claimDeadlineAt,
            },
            commitmentState: commitment.state,
            commitmentOutcome: isFinalOrSettled ? commitment.outcome : null,
            principal: commitment.principal,
            claimAddress: deriveBonusClaimPda(
              new PublicKey(cohort.programId),
              deriveBonusPoolPda(
                new PublicKey(cohort.programId),
                new PublicKey(cohort.cohortAddress),
              ),
              new PublicKey(commitment.address),
            ).toBase58(),
            bonusClaim: bonusClaim
              ? {
                  address: bonusClaim.address,
                  amount: bonusClaim.amount,
                  claimedAt: bonusClaim.claimedAt,
                }
              : null,
            chainNow,
          })
        : null;

    const projected: components["schemas"]["Commitment"] = {
      address: commitment.address,
      cohortId: cohort.cohortId,
      state: commitment.state,
      outcome: isFinalOrSettled ? commitment.outcome : null,
      lockedAt: toRfc3339Seconds(commitment.lockedAt),
      cutoffAt: toRfc3339Seconds(commitment.cutoffAt),
      withdrawnAt:
        commitment.withdrawnAt !== null ? toRfc3339Seconds(commitment.withdrawnAt) : null,
      reviewDueAt: toRfc3339Seconds(commitment.reviewDueAt),
      appealClosesAt:
        commitment.appealClosesAt !== null ? toRfc3339Seconds(commitment.appealClosesAt) : null,
      appealReviewDueAt:
        commitment.appealReviewDueAt !== null
          ? toRfc3339Seconds(commitment.appealReviewDueAt)
          : null,
      finalizedAt,
      settledAt,
      funds,
      reason,
      submissionStatus: {
        attemptsUsed,
        canSubmit,
      },
      ...(bonus !== null ? { bonus } : {}),
      ...(fixedReward ? { fixedReward } : {}),
      ...(extension ? { extension } : {}),
      ...(hybridReceipt
        ? {
            payment: {
              settledAt:
                hybridReceipt.settledAt === null ? null : toRfc3339Seconds(hybridReceipt.settledAt),
            },
          }
        : {}),
    };

    return {
      ok: true,
      status: 200,
      data: {
        wallet,
        canEnroll: false,
        commitment: projected,
      },
    };
  } catch (error) {
    if (error instanceof ChainUnavailableError) {
      return {
        ok: false,
        status: 503,
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Devnet state is temporarily unavailable.",
      };
    }
    return {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "Could not load your commitment status right now.",
    };
  }
}
