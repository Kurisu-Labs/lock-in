import type { components } from "../generated/phase-a";
import { COURSE_DATA } from "../policy";
import type { ServiceResult } from "./auth";
import type { ServerConfig } from "./config";
import { getCourseGradingConfig } from "./course-grading";
import { toRfc3339Seconds } from "./crypto";
import { type ChainClient, ChainUnavailableError, type OnChainCohortState } from "./solana";

export function computeOpeningPreview(
  principal: bigint,
  slashBps: number,
): components["schemas"]["OpeningPreview"] {
  const bpsDenominator = BigInt(10_000);
  const failSlash = (principal * BigInt(slashBps)) / bpsDenominator;
  const failRefund = principal - failSlash;

  return {
    principal: principal.toString(),
    passRefund: principal.toString(),
    failRefund: failRefund.toString(),
    failSlash: failSlash.toString(),
  };
}

export function mapCohortToCourse(
  cohort: OnChainCohortState,
  config: ServerConfig,
): components["schemas"]["Course"] {
  const isV2 = cohort.policyVersion === "v2" && Boolean(cohort.v2);
  const v2 = cohort.v2;
  const bonusPool: components["schemas"]["CohortBonusPoolSummary"] | null =
    isV2 && v2 && !cohort.openCourse
      ? {
          poolAddress: v2.bonusPool.address,
          vaultAddress: v2.bonusPool.vaultAddress,
          status: v2.bonusPool.status,
          bonusCapBps: v2.bonusCapBps,
          protocolFeeBps: v2.protocolFeeBps,
          maxSlashBps: v2.maxSlashBps,
          reserveDestination: v2.reserve,
          feeDestination: v2.feeDestination,
          poolFinalizeDeadlineAt: toRfc3339Seconds(v2.poolFinalizeDeadlineAt),
          claimDurationSeconds: v2.claimDurationSeconds,
          enrolledCount: cohort.enrolledCount,
          settledCount: v2.bonusPool.settledCount,
          passingStakeTotal: v2.bonusPool.passingStakeTotal.toString(),
          slashRecorded: v2.bonusPool.slashRecorded.toString(),
          feeAmount: v2.bonusPool.feeAmount.toString(),
          bonusBudget: v2.bonusPool.bonusBudget.toString(),
          bonusPaid: v2.bonusPool.bonusPaid.toString(),
          snapshotAt:
            v2.bonusPool.snapshotAt !== null ? toRfc3339Seconds(v2.bonusPool.snapshotAt) : null,
          claimDeadlineAt:
            v2.bonusPool.claimDeadlineAt !== null
              ? toRfc3339Seconds(v2.bonusPool.claimDeadlineAt)
              : null,
        }
      : null;

  const grading = getCourseGradingConfig(config.course.courseId, cohort.rubricVersion, cohort.cohortAddress);

  return {
    courseId: config.course.courseId,
    title: config.course.title,
    description: config.course.description,
    rubricVersion: cohort.rubricVersion,
    courseUrl: config.course.courseUrl,
    ...(grading && {
      assessment: {
        requiresArtifact: grading.requiresArtifact,
        passingScore: grading.passingScore,
        totalQuestions: grading.totalQuestions,
      },
    }),
    cohort: {
      cohortId: cohort.cohortId,
      cluster: config.cluster,
      programId: cohort.programId,
      cohortAddress: cohort.cohortAddress,
      testMint: cohort.testMint,
      decimals: 6,
      slashDestination: cohort.slashDestination,
      enrollmentOpensAt: toRfc3339Seconds(cohort.enrollmentOpensAt),
      enrollmentClosesAt: toRfc3339Seconds(cohort.enrollmentClosesAt),
      courseDeadlineAt: toRfc3339Seconds(cohort.courseDeadlineAt),
      reviewSeconds: cohort.reviewSeconds,
      appealSeconds: cohort.appealSeconds,
      appealReviewSeconds: cohort.appealReviewSeconds,
      enrollmentPaused: cohort.enrollmentPaused,
      openingPreview: computeOpeningPreview(cohort.principal, cohort.slashBps),
      slashBps: cohort.slashBps,
      maxAttempts: 2,
      policyVersion: isV2 ? "v2" : "v1",
      ...(!cohort.openCourse ? { bonusPool } : {}),
      ...(cohort.selfPaced ? { selfPaced: cohort.selfPaced } : {}),
      ...(cohort.openCourse
        ? {
            openCourse: {
              bonus: cohort.openCourse.bonus.toString(),
              canReserveBonus: cohort.openCourse.canReserveBonus,
            },
          }
        : {}),
      ...(cohort.hybrid
        ? {
            hybrid: {
              price: cohort.hybrid.price.toString(),
              cashback: cohort.hybrid.cashback.toString(),
              creator: cohort.hybrid.creator,
              sponsor: cohort.hybrid.sponsor,
            },
          }
        : {}),
    },
  };
}

export async function getPublishedCourse(
  chain: ChainClient,
  config: ServerConfig,
): Promise<ServiceResult<components["schemas"]["Course"]>> {
  if (config.mode === "mock") {
    return { ok: true, status: 200, data: COURSE_DATA };
  }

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

    return {
      ok: true,
      status: 200,
      data: mapCohortToCourse(cohort, config),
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
      message: "Could not load the published course right now.",
    };
  }
}
