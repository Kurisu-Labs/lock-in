import type { components } from "../generated/phase-a";
import { COURSE_DATA } from "../policy";
import type { ServiceResult } from "./auth";
import type { ServerConfig } from "./config";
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
  return {
    courseId: config.course.courseId,
    title: config.course.title,
    description: config.course.description,
    rubricVersion: cohort.rubricVersion,
    courseUrl: config.course.courseUrl,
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
