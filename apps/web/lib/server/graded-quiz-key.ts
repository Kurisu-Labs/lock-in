import { GRADED_QUESTIONS } from "../course-content";
import { DEFAULT_COURSE_META } from "./config";

if (typeof window !== "undefined") {
  throw new Error(
    "apps/web/lib/server/graded-quiz-key.ts is server-only and must never be imported in browser code.",
  );
}

export interface GradedAnswerKeyEntry {
  questionId: string;
  correctOptionId: string;
  explanation: string;
}

export interface GradedQuizRubricConfig {
  courseId: string;
  rubricVersion: string;
  totalQuestions: number;
  passingScore: number;
  requiresArtifact: boolean;
}

export const GRADED_QUIZ_ANSWER_KEY: readonly GradedAnswerKeyEntry[] = [
  {
    questionId: "account-owner",
    correctOptionId: "program-id",
    explanation: "The owner field stores the program ID with write authority over the account.",
  },
  {
    questionId: "token-balance-check",
    correctOptionId: "token-balances",
    explanation: "Finalized pre/post token balances record the actual on-chain movement.",
  },
  {
    questionId: "escrow-recovery",
    correctOptionId: "manual-claim",
    explanation: "Manual claim calls the exact same permissionless settleCommitment instruction.",
  },
] as const;

export const GRADED_QUIZ_RUBRIC_CONFIG: GradedQuizRubricConfig = {
  courseId: DEFAULT_COURSE_META.courseId,
  rubricVersion: "1.0.0",
  totalQuestions: GRADED_QUIZ_ANSWER_KEY.length,
  passingScore: GRADED_QUIZ_ANSWER_KEY.length,
  requiresArtifact: true,
};

const ANSWER_KEY_MAP = new Map<string, GradedAnswerKeyEntry>(
  GRADED_QUIZ_ANSWER_KEY.map((entry) => [entry.questionId, entry]),
);

const RUBRIC_OPTIONS_MAP = new Map<string, Set<string>>(
  GRADED_QUESTIONS.map((q) => [q.questionId, new Set(q.options.map((o) => o.optionId))]),
);

export function getGradedQuizAnswerKey(): ReadonlyMap<string, GradedAnswerKeyEntry> {
  return ANSWER_KEY_MAP;
}

export function getGradedQuizRubricOptions(): ReadonlyMap<string, ReadonlySet<string>> {
  return RUBRIC_OPTIONS_MAP;
}

/**
 * Verifies 1-to-1 integrity between public GRADED_QUESTIONS prompts and
 * server-only GRADED_QUIZ_ANSWER_KEY entries.
 */
export function validateGradedQuizKeyIntegrity(): void {
  if (GRADED_QUESTIONS.length !== GRADED_QUIZ_ANSWER_KEY.length) {
    throw new Error(
      `Graded quiz count mismatch: ${GRADED_QUESTIONS.length} prompts vs ${GRADED_QUIZ_ANSWER_KEY.length} answer keys.`,
    );
  }

  for (const question of GRADED_QUESTIONS) {
    const key = ANSWER_KEY_MAP.get(question.questionId);
    if (!key) {
      throw new Error(`Missing server answer key for graded question "${question.questionId}".`);
    }
    const optionIds = RUBRIC_OPTIONS_MAP.get(question.questionId);
    if (!optionIds?.has(key.correctOptionId)) {
      throw new Error(
        `Answer key option "${key.correctOptionId}" is not a valid option for "${question.questionId}".`,
      );
    }
  }
}
