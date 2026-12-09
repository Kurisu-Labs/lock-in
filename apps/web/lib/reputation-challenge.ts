import httpFixtures from "../../../contracts/fixtures/http.json";
import { type ApiResponse, apiGetChallengeContent } from "./client/api";
import type { components } from "./generated/phase-a";
import type { ScenarioDefinition } from "./policy";

export type ChallengeEligibilityResponse =
  components["schemas"]["ChallengeEligibilityResponse"];
export type CountedCompletionCourse = components["schemas"]["CountedCompletionCourse"];
export type ChallengeContentResponse = components["schemas"]["ChallengeContentResponse"];
export type ChallengeTask = components["schemas"]["ChallengeTask"];

export type ChallengeAccessState =
  | { kind: "unauthenticated"; status: 401; message: string }
  | { kind: "unavailable"; status: 503; message: string }
  | { kind: "ready"; status: 200; eligibility: ChallengeEligibilityResponse };

export type ChallengeContentLoadResult =
  | { ok: true; payload: ChallengeContentResponse }
  | { ok: false; status: 401 | 403 | 404 | 503; message: string };

export const CHALLENGE_SLUG = "solana-escrow-audit-challenge" as const;
export const CHALLENGE_URL = `/challenges/${CHALLENGE_SLUG}`;

export const CHALLENGE_PUBLIC_SUMMARY = {
  challengeId: CHALLENGE_SLUG,
  slug: CHALLENGE_SLUG,
  title: "Solana Escrow Audit Challenge",
  description:
    "An internal Devnet audit challenge unlocked by verified completion history across two distinct approved Lock-In courses.",
  durationLabel: "60 min",
  taskCount: 3,
  requiredDistinctCourses: 2,
  publicOutline: [
    {
      number: "01",
      title: "Trace v2 slash routing into the cohort bonus vault",
      duration: "20 min",
    },
    {
      number: "02",
      title: "Recompute bonus cap and floor rounding invariants",
      duration: "20 min",
    },
    {
      number: "03",
      title: "Verify permissionless pool closure and reserve reconciliation",
      duration: "20 min",
    },
  ],
} as const;

const LOCKED_FIXTURE = httpFixtures.challengeEligibilityLocked.response
  .body as ChallengeEligibilityResponse;
const UNLOCKED_FIXTURE = httpFixtures.challengeEligibilityUnlocked.response
  .body as ChallengeEligibilityResponse;

const ZERO_PASS_ELIGIBILITY: ChallengeEligibilityResponse = {
  challengeId: CHALLENGE_SLUG,
  slug: CHALLENGE_SLUG,
  title: CHALLENGE_PUBLIC_SUMMARY.title,
  requiredDistinctCourses: 2,
  qualifiedCount: 0,
  remainingRequired: 2,
  duplicateCompletionsExcluded: 0,
  eligible: false,
  countedCourses: [],
  requirementMessage: "Pass 2 distinct approved courses to unlock this internal challenge.",
};

export function deriveChallengeAccessFromScenario(
  scenario: ScenarioDefinition,
): ChallengeAccessState {
  if (scenario.status === 401) {
    return {
      kind: "unauthenticated",
      status: 401,
      message: scenario.error?.message ?? "Sign in with your wallet.",
    };
  }

  if (scenario.status === 503 || scenario.status >= 500) {
    return {
      kind: "unavailable",
      status: 503,
      message: scenario.error?.message ?? "Challenge eligibility is temporarily unavailable.",
    };
  }

  // Mock demo mapping:
  // - appealOverturned / settledPassBonusClaimed: qualified wallet (2 distinct verified courses)
  // - finalPass / settledPass / settledPassBonusPending / settledPassBonusClaimable: 1 distinct course + 1 duplicate excluded
  // - all other scenarios: 0 verified courses
  if (scenario.id === "appealOverturned" || scenario.id === "settledPassBonusClaimed") {
    return {
      kind: "ready",
      status: 200,
      eligibility: UNLOCKED_FIXTURE,
    };
  }

  if (
    scenario.id === "finalPass" ||
    scenario.id === "settledPass" ||
    scenario.id === "settledPassBonusPending" ||
    scenario.id === "settledPassBonusClaimable"
  ) {
    return {
      kind: "ready",
      status: 200,
      eligibility: LOCKED_FIXTURE,
    };
  }

  return {
    kind: "ready",
    status: 200,
    eligibility: ZERO_PASS_ELIGIBILITY,
  };
}

export function mapChallengeEligibilityApiResponse(
  response: ApiResponse<ChallengeEligibilityResponse>,
): ChallengeAccessState {
  if (response.ok) {
    return {
      kind: "ready",
      status: 200,
      eligibility: response.data,
    };
  }

  if (response.status === 401) {
    return {
      kind: "unauthenticated",
      status: 401,
      message: response.error.message || "Sign in with your wallet.",
    };
  }

  return {
    kind: "unavailable",
    status: 503,
    message: response.error.message || "Challenge eligibility is temporarily unavailable.",
  };
}

export function mapChallengeContentApiResponse(
  response: ApiResponse<ChallengeContentResponse>,
): ChallengeContentLoadResult {
  if (response.ok) {
    return {
      ok: true,
      payload: response.data,
    };
  }

  if (response.status === 401) {
    return { ok: false, status: 401, message: response.error.message || "Sign in with your wallet." };
  }
  if (response.status === 403) {
    return {
      ok: false,
      status: 403,
      message:
        response.error.message ||
        "Two distinct approved course PASS outcomes are required to open this challenge.",
    };
  }
  if (response.status === 404) {
    return { ok: false, status: 404, message: response.error.message || "Challenge not found." };
  }
  return {
    ok: false,
    status: 503,
    message: response.error.message || "Challenge content is temporarily unavailable.",
  };
}

export async function loadChallengeContentMock(
  access: ChallengeAccessState,
): Promise<ChallengeContentLoadResult> {
  if (process.env.NEXT_PUBLIC_LOCKIN_MODE !== "live") {
    if (access.kind === "unauthenticated") {
      return { ok: false, status: 401, message: access.message };
    }
    if (access.kind === "unavailable") {
      return { ok: false, status: 503, message: access.message };
    }
    if (!access.eligibility.eligible) {
      return {
        ok: false,
        status: 403,
        message: access.eligibility.requirementMessage,
      };
    }

    const { MOCK_ESCROW_AUDIT_CHALLENGE } = await import("./challenge-mock-content");
    return { ok: true, payload: MOCK_ESCROW_AUDIT_CHALLENGE };
  }

  return { ok: false, status: 503, message: "Challenge content requires server verification." };
}

export async function loadChallengeContent(
  mode: "mock" | "live",
  slug: string,
  access: ChallengeAccessState,
  fetchChallenge: (targetSlug: string) => Promise<ApiResponse<ChallengeContentResponse>> = apiGetChallengeContent,
): Promise<ChallengeContentLoadResult> {
  if (mode === "live") {
    const response = await fetchChallenge(slug);
    return mapChallengeContentApiResponse(response);
  }

  return loadChallengeContentMock(access);
}
