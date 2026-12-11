import httpFixtures from "../../../contracts/fixtures/http.json";
import settlementFixtures from "../../../contracts/fixtures/settlement.json";
import { COURSE_MODULES } from "./course-content";
import type { components } from "./generated/phase-a";

export type Course = components["schemas"]["Course"];
export type Cohort = components["schemas"]["Cohort"];
export type CohortBonusPoolSummary = components["schemas"]["CohortBonusPoolSummary"];
export type MyCommitment = components["schemas"]["MyCommitment"];
export type Commitment = components["schemas"]["Commitment"];
export type CommitmentBonus = components["schemas"]["CommitmentBonus"];
export type FinalFunds = components["schemas"]["FinalFunds"];
export type SubmissionReceipt = components["schemas"]["SubmissionReceipt"];
export type ApiError = components["schemas"]["Error"];

export interface FinalizedCommitment extends Commitment {
  state: "FINAL" | "SETTLED";
  outcome: "PASS" | "FAIL" | "CANCELLED";
  funds: FinalFunds;
}

// Narrow Commitment manually because OpenAPI 3.1 if/then emits `& unknown` in generated types.
export function isFinalOrSettled(
  commitment: Commitment,
): commitment is FinalizedCommitment {
  return (
    (commitment.state === "FINAL" || commitment.state === "SETTLED") &&
    commitment.outcome !== null &&
    commitment.funds !== null
  );
}

export function canClaimLateReviewRefund(
  commitment: Pick<Commitment, "state" | "reviewDueAt" | "appealReviewDueAt">,
  nowMs: number | null,
): boolean {
  const deadline = commitment.state === "ACTIVE"
    ? commitment.reviewDueAt
    : commitment.state === "APPEALED" ? commitment.appealReviewDueAt : null;
  return deadline !== null && nowMs !== null && nowMs >= Date.parse(deadline);
}

export const SETTLEMENT_POLICY = settlementFixtures.policy;
export const SETTLEMENT_CASES = settlementFixtures.cases;
export const COURSE_DATA = httpFixtures.course.response.body as Course;
export const COURSE_DATA_V2 = httpFixtures.courseV2.response.body as Course;
export const SIM_REFERENCE_NOW = "2027-01-05T12:00:00Z";

export function getEnrollmentWindow(
  cohort: Pick<Cohort, "enrollmentOpensAt" | "enrollmentClosesAt" | "openCourse">,
  nowMs: number,
): "upcoming" | "open" | "closed" {
  if (cohort.openCourse) return "open";
  if (nowMs < Date.parse(cohort.enrollmentOpensAt)) return "upcoming";
  if (nowMs >= Date.parse(cohort.enrollmentClosesAt)) return "closed";
  return "open";
}

export interface CourseCatalogItem {
  slug: string;
  course: Course;
  coursePath: string;
  rulesPath: string;
  lessonsCount: number;
  durationLabel: string;
}

export interface EnrolledCourseItem {
  courseItem: CourseCatalogItem;
  commitment: Commitment;
}

function slugFromCourseUrl(courseUrl: string): string {
  const segments = courseUrl.split("/").filter(Boolean);
  return segments[segments.length - 1] ?? "solana-foundations";
}

export const DEFAULT_COURSE_SLUG = slugFromCourseUrl(COURSE_DATA.courseUrl);

// Phase A serves one active pilot course from GET /v1/course.
// Wrapping it as a list lets /courses, /courses/[slug], and /dashboard scale cleanly in Phase B.
export const PUBLISHED_COURSES: readonly CourseCatalogItem[] = [
  {
    slug: DEFAULT_COURSE_SLUG,
    course: COURSE_DATA,
    coursePath: `/courses/${DEFAULT_COURSE_SLUG}`,
    rulesPath: `/courses/${DEFAULT_COURSE_SLUG}/rules`,
    lessonsCount: COURSE_MODULES.length,
    durationLabel: "14 days",
  },
] as const;

export function getCourseBySlug(slug: string): CourseCatalogItem | null {
  return PUBLISHED_COURSES.find((item) => item.slug === slug) ?? null;
}

export function getEnrolledCourses(scenario: ScenarioDefinition): EnrolledCourseItem[] {
  const commitment = scenario.data?.commitment ?? null;
  if (!commitment) return [];
  if (commitment.bonus) {
    const v2Course: Course =
      commitment.bonus.poolStatus === "OPEN" && COURSE_DATA_V2.cohort.bonusPool
        ? {
            ...COURSE_DATA_V2,
            cohort: {
              ...COURSE_DATA_V2.cohort,
              bonusPool: {
                ...COURSE_DATA_V2.cohort.bonusPool,
                status: "OPEN",
                settledCount: 2,
                snapshotAt: null,
                claimDeadlineAt: null,
              },
            },
          }
        : COURSE_DATA_V2;
    return [{ courseItem: { ...PUBLISHED_COURSES[0], course: v2Course }, commitment }];
  }
  return [{ courseItem: PUBLISHED_COURSES[0], commitment }];
}

export const MOCK_WALLET_ADDRESS = httpFixtures.walletSession.response.body.wallet;
export const MOCK_CHALLENGE = httpFixtures.walletChallenge.response.body;

export type ScenarioId =
  | "unauthenticated"
  | "chainUnavailable"
  | "eligible"
  | "noPermit"
  | "active"
  | "retakeAvailable"
  | "withdrawn"
  | "provisionalFail"
  | "appealed"
  | "finalPass"
  | "finalFail"
  | "reviewTimedOut"
  | "settledPass"
  | "settledPassBonusPending"
  | "settledPassBonusClaimable"
  | "settledPassBonusClaimed"
  | "settledFail"
  | "appealOverturned";

export type SubmissionMockMode =
  | "accepted"
  | "replay"
  | "conflict"
  | "closed";

export interface ScenarioDefinition {
  id: ScenarioId;
  label: string;
  group: "Auth & Errors" | "Pre-Lock" | "Active" | "Review & Appeal" | "Final & Settled";
  status: number;
  data?: MyCommitment;
  error?: ApiError;
}

const withdrawnCommitment: MyCommitment = {
  wallet: MOCK_WALLET_ADDRESS,
  canEnroll: false,
  commitment: {
    ...(httpFixtures.active.response.body.commitment as Commitment),
    cutoffAt: "2027-01-08T14:00:00Z",
    withdrawnAt: "2027-01-08T14:00:00Z",
    reviewDueAt: "2027-01-10T14:00:00Z",
    submissionStatus: {
      attemptsUsed: 1,
      canSubmit: false,
    },
  },
};

const finalFailCommitment: MyCommitment = {
  wallet: MOCK_WALLET_ADDRESS,
  canEnroll: false,
  commitment: {
    ...(httpFixtures.settledFail.response.body.commitment as Commitment),
    state: "FINAL",
    settledAt: null,
  },
};

export const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    id: "unauthenticated",
    label: "401 Not signed in",
    group: "Auth & Errors",
    status: httpFixtures.unauthenticated.response.status,
    error: httpFixtures.unauthenticated.response.body as ApiError,
  },
  {
    id: "chainUnavailable",
    label: "503 Devnet unavailable",
    group: "Auth & Errors",
    status: httpFixtures.chainUnavailable.response.status,
    error: httpFixtures.chainUnavailable.response.body as ApiError,
  },
  {
    id: "eligible",
    label: "Eligible (no lock)",
    group: "Pre-Lock",
    status: httpFixtures.eligible.response.status,
    data: httpFixtures.eligible.response.body as MyCommitment,
  },
  {
    id: "noPermit",
    label: "No invite permit",
    group: "Pre-Lock",
    status: httpFixtures.noPermit.response.status,
    data: httpFixtures.noPermit.response.body as MyCommitment,
  },
  {
    id: "active",
    label: "Active (0/2 attempts)",
    group: "Active",
    status: httpFixtures.active.response.status,
    data: httpFixtures.active.response.body as MyCommitment,
  },
  {
    id: "retakeAvailable",
    label: "Active (retake open)",
    group: "Active",
    status: httpFixtures.retakeAvailable.response.status,
    data: httpFixtures.retakeAvailable.response.body as MyCommitment,
  },
  {
    id: "withdrawn",
    label: "Withdrawn (awaiting review)",
    group: "Active",
    status: 200,
    data: withdrawnCommitment,
  },
  {
    id: "provisionalFail",
    label: "Provisional fail (72h appeal)",
    group: "Review & Appeal",
    status: httpFixtures.provisionalFail.response.status,
    data: httpFixtures.provisionalFail.response.body as MyCommitment,
  },
  {
    id: "appealed",
    label: "Appealed (under review)",
    group: "Review & Appeal",
    status: httpFixtures.appealed.response.status,
    data: httpFixtures.appealed.response.body as MyCommitment,
  },
  {
    id: "finalPass",
    label: "Final PASS (claim ready)",
    group: "Final & Settled",
    status: httpFixtures.finalPass.response.status,
    data: httpFixtures.finalPass.response.body as MyCommitment,
  },
  {
    id: "finalFail",
    label: "Final FAIL (claim ready)",
    group: "Final & Settled",
    status: 200,
    data: finalFailCommitment,
  },
  {
    id: "reviewTimedOut",
    label: "Review timeout (CANCELLED)",
    group: "Final & Settled",
    status: httpFixtures.reviewTimedOut.response.status,
    data: httpFixtures.reviewTimedOut.response.body as MyCommitment,
  },
  {
    id: "settledPass",
    label: "Settled PASS",
    group: "Final & Settled",
    status: httpFixtures.settledPass.response.status,
    data: httpFixtures.settledPass.response.body as MyCommitment,
  },
  {
    id: "settledPassBonusPending",
    label: "Settled PASS (v2 pool open)",
    group: "Final & Settled",
    status: httpFixtures.settledPassBonusPending.response.status,
    data: httpFixtures.settledPassBonusPending.response.body as MyCommitment,
  },
  {
    id: "settledPassBonusClaimable",
    label: "Settled PASS (v2 bonus ready)",
    group: "Final & Settled",
    status: httpFixtures.settledPassBonusClaimable.response.status,
    data: httpFixtures.settledPassBonusClaimable.response.body as MyCommitment,
  },
  {
    id: "settledPassBonusClaimed",
    label: "Settled PASS (v2 bonus claimed)",
    group: "Final & Settled",
    status: httpFixtures.settledPassBonusClaimed.response.status,
    data: httpFixtures.settledPassBonusClaimed.response.body as MyCommitment,
  },
  {
    id: "settledFail",
    label: "Settled FAIL (slashed)",
    group: "Final & Settled",
    status: httpFixtures.settledFail.response.status,
    data: httpFixtures.settledFail.response.body as MyCommitment,
  },
  {
    id: "appealOverturned",
    label: "Settled PASS (appeal won)",
    group: "Final & Settled",
    status: httpFixtures.appealOverturned.response.status,
    data: httpFixtures.appealOverturned.response.body as MyCommitment,
  },
] as const;

export const SUBMISSION_FIXTURES = {
  accepted: {
    request: { headers: httpFixtures.submissionAccepted.request.headers },
    response: httpFixtures.submissionAccepted.response,
  },
  replay: {
    response: httpFixtures.submissionReplay.response,
  },
  conflict: {
    response: httpFixtures.submissionConflict.response,
  },
  closed: {
    response: httpFixtures.submissionClosed.response,
  },
} as const;

export function getScenario(id: ScenarioId): ScenarioDefinition {
  return SCENARIOS.find((item) => item.id === id) ?? SCENARIOS[2];
}
