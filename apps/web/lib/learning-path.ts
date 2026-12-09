import { COURSE_DATA, DEFAULT_COURSE_SLUG, type ScenarioDefinition, isFinalOrSettled } from "./policy";

// Proposed Sprint 1 contract types (to be aligned with B1-01 OpenAPI types in B1-04).
export type LearningPathStepStatus = "AVAILABLE" | "LOCKED" | "PASSED";

export interface LearningPathStep {
  courseId: string;
  slug: string;
  title: string;
  status: LearningPathStepStatus;
}

export interface LearningPathResponse {
  pathId: string;
  steps: readonly LearningPathStep[];
}

export type LearningPathAccessState =
  | {
      kind: "unauthenticated";
      status: 401;
      message: string;
    }
  | {
      kind: "unavailable";
      status: 503;
      message: string;
    }
  | {
      kind: "ready";
      status: 200;
      path: LearningPathResponse;
    };

export interface RestrictedLabExercise {
  id: string;
  number: string;
  title: string;
  duration: string;
  objective: string;
  steps: readonly string[];
  commandSnippet: string;
  verificationChecklist: readonly string[];
}

export interface RestrictedTransactionLabPayload {
  courseId: string;
  slug: string;
  labVersion: string;
  summaryNote: string;
  exercises: readonly RestrictedLabExercise[];
}

export interface Course2PublicOutlineItem {
  number: string;
  title: string;
  duration: string;
}

export interface GatedCoursePublicSummary {
  courseId: string;
  slug: string;
  title: string;
  description: string;
  coursePath: string;
  learningPathId: string;
  learningPathSlug: string;
  learningPathTitle: string;
  durationLabel: string;
  exerciseCount: number;
  prerequisiteCourseId: string;
  prerequisiteCourseSlug: string;
  prerequisiteCourseTitle: string;
  publicOutline: readonly Course2PublicOutlineItem[];
}

export const LEARNING_PATH_ID = "solana-basics";
export const LEARNING_PATH_TITLE = "Solana Basics";
export const LEARNING_PATH_DESCRIPTION =
  "Finish Solana Foundations with a confirmed PASS to unlock the hands-on Solana Transaction Lab.";
export const LEARNING_PATH_URL = `/paths/${LEARNING_PATH_ID}`;

export const COURSE_2_SLUG = "solana-transaction-lab";
// Provisional stable UUID for mock/fixture alignment until B1-01 freezes the OpenAPI registry.
export const COURSE_2_ID = "8f4b2b10-5c73-4f16-9d42-3a8e1b02c102";

export const COURSE_2_PUBLIC_SUMMARY: GatedCoursePublicSummary = {
  courseId: COURSE_2_ID,
  slug: COURSE_2_SLUG,
  title: "Solana Transaction Lab",
  description:
    "A short hands-on Devnet lab focused on decoding instruction account keys, verifying PDA authority checks, and auditing SPL token balance diffs.",
  coursePath: `/courses/${COURSE_2_SLUG}`,
  learningPathId: LEARNING_PATH_ID,
  learningPathSlug: LEARNING_PATH_ID,
  learningPathTitle: LEARNING_PATH_TITLE,
  durationLabel: "45 min",
  exerciseCount: 3,
  prerequisiteCourseId: COURSE_DATA.courseId,
  prerequisiteCourseSlug: DEFAULT_COURSE_SLUG,
  prerequisiteCourseTitle: COURSE_DATA.title,
  publicOutline: [
    {
      number: "01",
      title: "Decode instruction accounts and signer flags",
      duration: "15 min",
    },
    {
      number: "02",
      title: "Verify canonical PDA seeds and program ownership",
      duration: "15 min",
    },
    {
      number: "03",
      title: "Reconcile SPL token pre and post balances",
      duration: "15 min",
    },
  ],
};

export interface LearningPathStepMetadata {
  stepNumber: string;
  courseId: string;
  slug: string;
  title: string;
  description: string;
  coursePath: string;
  durationLabel: string;
  unitLabel: string;
  requirementNote: string;
}

export const LEARNING_PATH_STEP_METADATA: readonly LearningPathStepMetadata[] = [
  {
    stepNumber: "01",
    courseId: COURSE_DATA.courseId,
    slug: DEFAULT_COURSE_SLUG,
    title: COURSE_DATA.title,
    description: COURSE_DATA.description,
    coursePath: `/courses/${DEFAULT_COURSE_SLUG}`,
    durationLabel: "14 days",
    unitLabel: "4 lessons · Graded quiz & artifact",
    requirementNote: "Complete and pass on an approved cohort to unlock Step 02.",
  },
  {
    stepNumber: "02",
    courseId: COURSE_2_PUBLIC_SUMMARY.courseId,
    slug: COURSE_2_PUBLIC_SUMMARY.slug,
    title: COURSE_2_PUBLIC_SUMMARY.title,
    description: COURSE_2_PUBLIC_SUMMARY.description,
    coursePath: COURSE_2_PUBLIC_SUMMARY.coursePath,
    durationLabel: COURSE_2_PUBLIC_SUMMARY.durationLabel,
    unitLabel: `${COURSE_2_PUBLIC_SUMMARY.exerciseCount} hands-on lab exercises`,
    requirementNote: `Requires confirmed PASS (FINAL or SETTLED) in ${COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}.`,
  },
];

export const LEARNING_PATH_FIXTURES = {
  passedStep1: {
    pathId: LEARNING_PATH_ID,
    steps: [
      {
        courseId: COURSE_DATA.courseId,
        slug: DEFAULT_COURSE_SLUG,
        title: COURSE_DATA.title,
        status: "PASSED",
      },
      {
        courseId: COURSE_2_ID,
        slug: COURSE_2_SLUG,
        title: COURSE_2_PUBLIC_SUMMARY.title,
        status: "AVAILABLE",
      },
    ],
  } satisfies LearningPathResponse,
  lockedStep2: {
    pathId: LEARNING_PATH_ID,
    steps: [
      {
        courseId: COURSE_DATA.courseId,
        slug: DEFAULT_COURSE_SLUG,
        title: COURSE_DATA.title,
        status: "AVAILABLE",
      },
      {
        courseId: COURSE_2_ID,
        slug: COURSE_2_SLUG,
        title: COURSE_2_PUBLIC_SUMMARY.title,
        status: "LOCKED",
      },
    ],
  } satisfies LearningPathResponse,
} as const;

export function hasConfirmedCourse1Pass(scenario: ScenarioDefinition): boolean {
  const commitment = scenario.data?.commitment ?? null;
  if (!commitment) return false;
  return isFinalOrSettled(commitment) && commitment.outcome === "PASS";
}

export function deriveLearningPathAccessFromScenario(
  scenario: ScenarioDefinition,
): LearningPathAccessState {
  if (scenario.status === 401) {
    return {
      kind: "unauthenticated",
      status: 401,
      message:
        scenario.error?.message ??
        "Sign in with your wallet to check your Solana Foundations completion status.",
    };
  }

  if (scenario.status === 503 || scenario.status >= 500) {
    return {
      kind: "unavailable",
      status: 503,
      message:
        scenario.error?.message ??
        "Unable to verify your Solana Devnet completion status right now. Please retry.",
    };
  }

  if (hasConfirmedCourse1Pass(scenario)) {
    return {
      kind: "ready",
      status: 200,
      path: LEARNING_PATH_FIXTURES.passedStep1,
    };
  }

  return {
    kind: "ready",
    status: 200,
    path: LEARNING_PATH_FIXTURES.lockedStep2,
  };
}

export function getCourse2Step(
  access: LearningPathAccessState,
): LearningPathStep | null {
  if (access.kind !== "ready") return null;
  return access.path.steps.find((step) => step.slug === COURSE_2_SLUG) ?? null;
}

export function isCourse2Accessible(access: LearningPathAccessState): boolean {
  const step = getCourse2Step(access);
  return step?.status === "AVAILABLE" || step?.status === "PASSED";
}

export function describeLockedReason(scenario: ScenarioDefinition): string {
  const commitment = scenario.data?.commitment ?? null;
  if (!commitment) {
    return "You do not have a confirmed PASS in Solana Foundations yet. Enroll in Course 1 and pass review to unlock this lab.";
  }

  if (commitment.state === "ACTIVE") {
    return "Your Solana Foundations commitment is still active. Finish and pass review before this lab unlocks.";
  }

  if (commitment.state === "PROVISIONAL_FAIL") {
    return "Your Solana Foundations result is currently provisional fail. This lab unlocks only after a confirmed PASS (including an overturned appeal).";
  }

  if (commitment.state === "APPEALED") {
    return "Your Solana Foundations appeal is still under review. Check back once a finalized PASS is recorded on Devnet.";
  }

  if (commitment.outcome === "FAIL") {
    return "Your Solana Foundations commitment ended with FAIL. A confirmed PASS on an approved Course 1 cohort is required to unlock this lab.";
  }

  if (commitment.outcome === "CANCELLED") {
    return "Your previous Solana Foundations commitment was cancelled. A confirmed PASS on an approved Course 1 cohort is required to unlock this lab.";
  }

  return "A confirmed FINAL or SETTLED PASS in Solana Foundations is required to unlock this lab.";
}

export type RestrictedLabLoadResult =
  | { ok: true; payload: RestrictedTransactionLabPayload }
  | { ok: false; status: 401 | 403 | 503; message: string };

// Strictly gate dynamic import behind verified access state.
// In B1-04, live mode swaps this loader to fetch the server-verified Course 2 content route.
export async function loadRestrictedTransactionLabMock(
  access: LearningPathAccessState,
): Promise<RestrictedLabLoadResult> {
  if (access.kind === "unauthenticated") {
    return {
      ok: false,
      status: 401,
      message: access.message,
    };
  }

  if (access.kind === "unavailable") {
    return {
      ok: false,
      status: 503,
      message: access.message,
    };
  }

  if (!isCourse2Accessible(access)) {
    return {
      ok: false,
      status: 403,
      message: "Solana Foundations PASS is required before restricted lab exercises can be loaded.",
    };
  }

  const mod = await import("./course-2-restricted-lab");
  return {
    ok: true,
    payload: mod.RESTRICTED_TRANSACTION_LAB_CONTENT,
  };
}
