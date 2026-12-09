import { DEFAULT_COURSE_META } from "./config";
import {
  GRADED_QUIZ_ANSWER_KEY,
  GRADED_QUIZ_RUBRIC_CONFIG,
  type GradedAnswerKeyEntry,
  getGradedQuizRubricOptions,
} from "./graded-quiz-key";

if (typeof window !== "undefined") {
  throw new Error(
    "apps/web/lib/server/course-grading.ts is server-only and must never be imported in browser code.",
  );
}

export type MilestoneKind = "QUIZ" | "ARTIFACT";
export type MilestoneStatus = "PENDING" | "PENDING_REVIEW" | "PASSED" | "FAILED";

export interface CourseMilestoneDefinition {
  key: string;
  kind: MilestoneKind;
  required: boolean;
}

export interface CourseGradingConfig {
  courseId: string;
  rubricVersion: string;
  passingScore: number;
  totalQuestions: number;
  requiresArtifact: boolean;
  answerKey: readonly GradedAnswerKeyEntry[];
  validOptions?: ReadonlyMap<string, ReadonlySet<string>>;
  milestones: readonly CourseMilestoneDefinition[];
}

export interface QuizScoreResult {
  score: number;
  total: number;
  passingScore: number;
  passed: boolean;
  gradedAt: Date;
}

export interface EvaluatedMilestone {
  milestoneKey: string;
  milestoneKind: MilestoneKind;
  status: MilestoneStatus;
  score: number | null;
  maxScore: number | null;
  passingScore: number | null;
  evaluatedAt: Date;
}

export interface SubmissionEvaluation {
  quiz: QuizScoreResult;
  milestones: readonly EvaluatedMilestone[];
  readyForAutoPass: boolean;
}

export const SOLANA_FOUNDATIONS_GRADING_CONFIG: CourseGradingConfig = {
  courseId: DEFAULT_COURSE_META.courseId,
  rubricVersion: GRADED_QUIZ_RUBRIC_CONFIG.rubricVersion,
  passingScore: GRADED_QUIZ_RUBRIC_CONFIG.passingScore,
  totalQuestions: GRADED_QUIZ_RUBRIC_CONFIG.totalQuestions,
  requiresArtifact: GRADED_QUIZ_RUBRIC_CONFIG.requiresArtifact,
  answerKey: GRADED_QUIZ_ANSWER_KEY,
  validOptions: getGradedQuizRubricOptions(),
  milestones: [
    { key: "graded-quiz", kind: "QUIZ", required: true },
    { key: "account-lookup-artifact", kind: "ARTIFACT", required: true },
  ],
};

const COURSE_GRADING_REGISTRY: readonly CourseGradingConfig[] = [
  SOLANA_FOUNDATIONS_GRADING_CONFIG,
  {
    // Earlier cohorts used this label for the same quiz and artifact criteria.
    ...SOLANA_FOUNDATIONS_GRADING_CONFIG,
    rubricVersion: "solana-foundations-v1",
  },
];

const BATCH5_QUIZ_ONLY_CONFIG: CourseGradingConfig = {
  ...SOLANA_FOUNDATIONS_GRADING_CONFIG,
  rubricVersion: "batch5-quiz-only-v1",
  requiresArtifact: false,
  milestones: [{ key: "graded-quiz", kind: "QUIZ", required: true }],
};

export function getCourseGradingConfig(
  courseId: string,
  rubricVersion: string,
  cohortAddress: string,
): CourseGradingConfig | undefined {
  if (
    cohortAddress &&
    cohortAddress === process.env.LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS?.trim() &&
    courseId === BATCH5_QUIZ_ONLY_CONFIG.courseId &&
    rubricVersion === BATCH5_QUIZ_ONLY_CONFIG.rubricVersion
  ) {
    return BATCH5_QUIZ_ONLY_CONFIG;
  }

  return COURSE_GRADING_REGISTRY.find(
    (config) => config.courseId === courseId && config.rubricVersion === rubricVersion,
  );
}

export function getValidOptionsForCourse(
  config: CourseGradingConfig,
): ReadonlyMap<string, ReadonlySet<string>> {
  return config.validOptions ?? getGradedQuizRubricOptions();
}

/**
 * Evaluates a learner's submitted quiz answers and optional artifact URL against
 * the server-side course grading configuration and milestone rules.
 */
export function evaluateSubmissionMilestones(
  answers: readonly { questionId: string; optionId: string }[],
  artifactUrl: string | null,
  config: CourseGradingConfig,
  evaluatedAt: Date = new Date(),
): SubmissionEvaluation {
  if (
    !Number.isInteger(config.totalQuestions) ||
    config.totalQuestions < 1 ||
    !Number.isInteger(config.passingScore) ||
    config.passingScore < 1 ||
    config.passingScore > config.totalQuestions
  ) {
    throw new Error(
      `Invalid grading threshold configuration: passingScore=${config.passingScore}, totalQuestions=${config.totalQuestions}.`,
    );
  }

  const keyByQuestion = new Map<string, string>(
    config.answerKey.map((entry) => [entry.questionId, entry.correctOptionId]),
  );

  let score = 0;
  const countedQuestions = new Set<string>();
  for (const answer of answers) {
    if (countedQuestions.has(answer.questionId)) continue;
    countedQuestions.add(answer.questionId);
    const expectedOption = keyByQuestion.get(answer.questionId);
    if (expectedOption !== undefined && answer.optionId === expectedOption) {
      score += 1;
    }
  }

  const passed = score >= config.passingScore;
  const quiz: QuizScoreResult = {
    score,
    total: config.totalQuestions,
    passingScore: config.passingScore,
    passed,
    gradedAt: evaluatedAt,
  };

  const milestones: EvaluatedMilestone[] = config.milestones.map((milestone) => {
    if (milestone.kind === "QUIZ") {
      return {
        milestoneKey: milestone.key,
        milestoneKind: "QUIZ",
        status: passed ? "PASSED" : "FAILED",
        score,
        maxScore: config.totalQuestions,
        passingScore: config.passingScore,
        evaluatedAt,
      };
    }

    // Artifact milestones always require human mentor verification; never auto-pass.
    return {
      milestoneKey: milestone.key,
      milestoneKind: "ARTIFACT",
      status: artifactUrl ? "PENDING_REVIEW" : "FAILED",
      score: null,
      maxScore: null,
      passingScore: null,
      evaluatedAt,
    };
  });

  const requiredMilestoneKeys = new Set(
    config.milestones.filter((m) => m.required).map((m) => m.key),
  );
  const allRequiredPassed = milestones
    .filter((m) => requiredMilestoneKeys.has(m.milestoneKey))
    .every((m) => m.milestoneKind === "QUIZ" && m.status === "PASSED");

  return {
    quiz,
    milestones,
    readyForAutoPass: !config.requiresArtifact && requiredMilestoneKeys.size > 0 && allRequiredPassed,
  };
}
