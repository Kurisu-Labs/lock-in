import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  type CourseGradingConfig,
  SOLANA_FOUNDATIONS_GRADING_CONFIG,
} from "../lib/server/course-grading";
import type { ExistingSettlementJob } from "../lib/server/ops-core";
import {
  type AutoPassStore,
  type ReviewDecisionRecord,
  type ReviewMilestoneRecord,
  type ReviewSubmissionRecord,
  type WorkerJobType,
  classifyCommitmentReviewRoute,
  processCommitmentReview,
} from "../lib/server/review-routing";
import {
  MemorySubmissionStore,
  recordLearnerSubmission,
} from "../lib/server/submission-service";
import {
  FakeChainClient,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

const QUIZ_ONLY_COURSE_CONFIG: CourseGradingConfig = {
  ...SOLANA_FOUNDATIONS_GRADING_CONFIG,
  courseId: "11111111-2222-4333-8444-555555555555",
  rubricVersion: "quiz-only-v1",
  passingScore: 2,
  totalQuestions: 3,
  requiresArtifact: false,
  milestones: [{ key: "graded-quiz", kind: "QUIZ", required: true }],
};

const PASSING_ANSWERS_2_OF_3 = [
  { questionId: "account-owner", optionId: "program-id" },
  { questionId: "token-balance-check", optionId: "token-balances" },
  { questionId: "escrow-recovery", optionId: "slashed" },
];

const PASSING_ANSWERS_3_OF_3 = [
  { questionId: "account-owner", optionId: "program-id" },
  { questionId: "token-balance-check", optionId: "token-balances" },
  { questionId: "escrow-recovery", optionId: "manual-claim" },
];

const FAILING_ANSWERS_1_OF_3 = [
  { questionId: "account-owner", optionId: "program-id" },
  { questionId: "token-balance-check", optionId: "memo-text" },
  { questionId: "escrow-recovery", optionId: "slashed" },
];

class MemoryAutoPassStore implements AutoPassStore {
  readonly decisions: ReviewDecisionRecord[] = [];
  readonly jobs = new Map<string, ExistingSettlementJob & { txSignature: string | null; lastError: string | null }>();
  nowClock: Date;

  constructor(
    private readonly submissionStore: MemorySubmissionStore,
    initialClock: Date,
  ) {
    this.nowClock = initialClock;
  }

  private jobKey(commitmentAddress: string, jobType: WorkerJobType): string {
    return `${commitmentAddress}:${jobType}`;
  }

  async getReviewContext(commitmentAddress: string): Promise<{
    submissions: ReviewSubmissionRecord[];
    milestones: ReviewMilestoneRecord[];
    decisions: ReviewDecisionRecord[];
  }> {
    const submissions: ReviewSubmissionRecord[] = this.submissionStore.rows
      .filter((r) => r.commitmentAddress === commitmentAddress)
      .map((r) => ({
        id: r.id,
        commitmentAddress: r.commitmentAddress,
        attempt: r.attempt,
        receivedAt: r.receivedAt,
        rubricVersion: r.rubricVersion,
        quizScore: r.quizScore,
        quizTotal: r.quizTotal,
        quizPassingScore: r.quizPassingScore,
        quizPassed: r.quizPassed,
        artifactUrl: r.artifactUrl,
        retakeUnlockedAt: r.retakeUnlockedAt,
      }));
    const milestones: ReviewMilestoneRecord[] = this.submissionStore
      .listMilestonesByCommitment(commitmentAddress)
      .map((m) => ({
        milestoneKey: m.milestoneKey,
        milestoneKind: m.milestoneKind,
        status: m.status,
        score: m.score,
        maxScore: m.maxScore,
        passingScore: m.passingScore,
        latestSubmissionId: m.latestSubmissionId,
        courseId: m.courseId,
      }));
    const decisions = this.decisions.filter((d) => d.commitmentAddress === commitmentAddress);
    return { submissions, milestones, decisions };
  }

  async getJob(
    commitmentAddress: string,
    jobType: WorkerJobType,
  ): Promise<ExistingSettlementJob | null> {
    const entry = this.jobs.get(this.jobKey(commitmentAddress, jobType));
    if (!entry) return null;
    return { status: entry.status, attempts: entry.attempts, updatedAt: entry.updatedAt };
  }

  async upsertAutoPassDecisionPending(params: {
    commitmentAddress: string;
    cohortId: string;
    wallet: string;
    submissionId: string;
    reason: string;
    verifierWallet: string;
    rubricVersion: string;
  }): Promise<{ decisionId: string }> {
    const existingFailed = this.decisions.find(
      (d) =>
        d.commitmentAddress === params.commitmentAddress &&
        d.action === "RECORD_PASS" &&
        d.txStatus === "FAILED",
    );
    if (existingFailed) {
      existingFailed.submissionId = params.submissionId;
      existingFailed.reason = params.reason;
      existingFailed.txStatus = "PENDING";
      return { decisionId: existingFailed.id };
    }
    const existingAnyPass = this.decisions.find(
      (d) => d.commitmentAddress === params.commitmentAddress && d.action === "RECORD_PASS",
    );
    if (existingAnyPass) {
      throw new Error("Duplicate RECORD_PASS decision constraint violation.");
    }
    const created: ReviewDecisionRecord = {
      id: randomUUID(),
      commitmentAddress: params.commitmentAddress,
      submissionId: params.submissionId,
      action: "RECORD_PASS",
      outcome: "PASS",
      txStatus: "PENDING",
      txSignature: null,
      reason: params.reason,
    };
    this.decisions.push(created);
    return { decisionId: created.id };
  }

  async markDecisionResult(
    decisionId: string,
    txStatus: "CONFIRMED" | "FAILED",
    txSignature: string | null,
  ): Promise<void> {
    const target = this.decisions.find((d) => d.id === decisionId);
    if (target) {
      target.txStatus = txStatus;
      if (txSignature) target.txSignature = txSignature;
    }
  }

  async recordJob(
    commitmentAddress: string,
    jobType: WorkerJobType,
    status: "CONFIRMED" | "FAILED",
    txSignature: string | null,
    lastError: string | null,
    attemptIncrement: number,
  ): Promise<void> {
    const key = this.jobKey(commitmentAddress, jobType);
    const existing = this.jobs.get(key);
    this.jobs.set(key, {
      status,
      attempts: (existing?.attempts ?? 0) + attemptIncrement,
      updatedAt: new Date(this.nowClock.getTime()),
      txSignature: txSignature ?? existing?.txSignature ?? null,
      lastError,
    });
  }
}

test("Worker auto-pass triggers record_pass once for quiz-only course and retries safely without duplicating decisions", async () => {
  const fixture = createTestCohortAndConfig();
  const cohort = { ...fixture.cohort, rubricVersion: QUIZ_ONLY_COURSE_CONFIG.rubricVersion };
  const config = {
    ...fixture.config,
    course: { ...fixture.config.course, courseId: QUIZ_ONLY_COURSE_CONFIG.courseId },
  };
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const submitAtSec = active.cutoffAt - 120;
  const submitTime = new Date(submitAtSec * 1000);

  const chain = new FakeChainClient(cohort, submitAtSec);
  chain.commitments.set(wallet.address, active);
  const submissionStore = new MemorySubmissionStore();

  const submitRes = await recordLearnerSubmission(chain, submissionStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: PASSING_ANSWERS_2_OF_3 },
    config,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    now: submitTime,
  });
  assert.equal(submitRes.ok, true);

  const autoPassStore = new MemoryAutoPassStore(submissionStore, submitTime);
  const sentReceivedAt: number[] = [];

  // Cycle 1: transient RPC outage exhausts 3 retries -> 1 FAILED decision row created, 1 submission row intact
  const cycle1 = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 10,
    cycleNow: submitTime,
    store: autoPassStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async (receivedAtSec) => {
      sentReceivedAt.push(receivedAtSec);
      throw new Error("429 Too Many Requests: RPC timeout");
    },
    retryOptions: { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 50, sleep: async () => {} },
  });
  assert.equal(cycle1.outcome, "FAILED");
  if (cycle1.outcome !== "FAILED") return;
  assert.equal(cycle1.attempts, 3);
  assert.equal(sentReceivedAt.length, 3);
  assert.equal(sentReceivedAt[0], submitAtSec);
  assert.equal(autoPassStore.decisions.length, 1);
  assert.equal(autoPassStore.decisions[0].txStatus, "FAILED");

  // Cycle 2 inside cooldown -> skipped, zero RPC calls, zero duplicate decisions
  const insideCooldown = new Date(submitTime.getTime() + 10_000);
  const cycle2 = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 20,
    cycleNow: insideCooldown,
    store: autoPassStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => {
      throw new Error("Should not be called inside cooldown");
    },
    retryOptions: { sleep: async () => {} },
  });
  assert.equal(cycle2.outcome, "SKIPPED");
  assert.equal(autoPassStore.decisions.length, 1);

  // Cycle 3 after cooldown (attempts=3 -> 30 * 2^2 = 120s cooldown) -> reuses SAME decisionId & confirms
  const afterCooldown = new Date(submitTime.getTime() + 125_000);
  autoPassStore.nowClock = afterCooldown;
  let confirmCalls = 0;
  const cycle3 = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 125,
    cycleNow: afterCooldown,
    store: autoPassStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async (receivedAtSec) => {
      confirmCalls += 1;
      assert.equal(receivedAtSec, submitAtSec);
      return "tx-auto-pass-confirmed-1";
    },
    retryOptions: { sleep: async () => {} },
  });
  assert.equal(cycle3.outcome, "CONFIRMED");
  if (cycle3.outcome !== "CONFIRMED") return;
  assert.equal(confirmCalls, 1);
  assert.equal(cycle3.decisionId, cycle1.decisionId);
  assert.equal(autoPassStore.decisions.length, 1);
  assert.equal(autoPassStore.decisions[0].txStatus, "CONFIRMED");
  assert.equal(autoPassStore.decisions[0].txSignature, "tx-auto-pass-confirmed-1");
  assert.equal(submissionStore.rows.length, 1);

  // Cycle 4 even if chain projection lagged as ACTIVE -> blocked by CONFIRMED decision (no duplicate tx)
  const cycle4 = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 130,
    cycleNow: new Date(afterCooldown.getTime() + 5000),
    store: autoPassStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => {
      throw new Error("Must never send duplicate record_pass after CONFIRMED decision");
    },
  });
  assert.equal(cycle4.outcome, "SKIPPED");
  assert.equal(autoPassStore.decisions.length, 1);
});

test("Solana Foundations preserves artifact requirement and routes passing quizzes to mentor queue", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const submitAtSec = active.cutoffAt - 200;
  const submitTime = new Date(submitAtSec * 1000);

  const chain = new FakeChainClient(cohort, submitAtSec);
  chain.commitments.set(wallet.address, active);
  const submissionStore = new MemorySubmissionStore();

  const submitRes = await recordLearnerSubmission(chain, submissionStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: {
      answers: PASSING_ANSWERS_3_OF_3,
      artifactUrl: "https://docs.google.com/document/d/solana-proof/edit",
    },
    config,
    now: submitTime,
  });
  assert.equal(submitRes.ok, true);

  const autoPassStore = new MemoryAutoPassStore(submissionStore, submitTime);
  let verifierTxCalled = false;
  const result = await processCommitmentReview({
    courseId: config.course.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 30,
    cycleNow: submitTime,
    store: autoPassStore,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => {
      verifierTxCalled = true;
      return "should-not-happen";
    },
  });

  assert.equal(verifierTxCalled, false);
  assert.equal(result.outcome, "MENTOR_QUEUE");
  if (result.outcome !== "MENTOR_QUEUE") return;
  assert.equal(result.item.queueReason, "ARTIFACT_REVIEW_REQUIRED");
  assert.equal(result.item.suggestedAction, "pass_or_fail");
  assert.equal(result.item.latestSubmission?.quizPassed, true);
  assert.equal(result.item.latestSubmission?.quizScore, 3);
  assert.equal(autoPassStore.decisions.length, 0);
});

test("Review router enforces state, cutoff, review timeout, verifier match, and mentor queue cases", async () => {
  const fixture = createTestCohortAndConfig();
  const cohort = { ...fixture.cohort, rubricVersion: QUIZ_ONLY_COURSE_CONFIG.rubricVersion };
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);

  const validSubmission: ReviewSubmissionRecord = {
    id: randomUUID(),
    commitmentAddress: active.address,
    attempt: 1,
    receivedAt: new Date((active.cutoffAt - 60) * 1000),
    rubricVersion: QUIZ_ONLY_COURSE_CONFIG.rubricVersion,
    quizScore: 3,
    quizTotal: 3,
    quizPassingScore: 2,
    quizPassed: true,
    artifactUrl: null,
    retakeUnlockedAt: null,
  };
  const passedMilestone: ReviewMilestoneRecord = {
    milestoneKey: "graded-quiz",
    milestoneKind: "QUIZ",
    status: "PASSED",
    score: 3,
    maxScore: 3,
    passingScore: 2,
    latestSubmissionId: validSubmission.id,
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
  };

  // 1. Late submission (receivedAt === cutoffAt) is rejected from auto-pass
  const lateRoute = classifyCommitmentReviewRoute({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: active.cutoffAt + 10,
    submissions: [{ ...validSubmission, receivedAt: new Date(active.cutoffAt * 1000) }],
    milestones: [passedMilestone],
    decisions: [],
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
  });
  assert.equal(lateRoute.route, "MENTOR_QUEUE");
  if (lateRoute.route === "MENTOR_QUEUE") {
    assert.equal(lateRoute.item.queueReason, "NO_SUBMISSION_PAST_CUTOFF");
  }

  // 2. Timed-out review window returns NO_ACTION (worker timeout cancellation handles it)
  const timedOutRoute = classifyCommitmentReviewRoute({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: active.reviewDueAt,
    submissions: [validSubmission],
    milestones: [passedMilestone],
    decisions: [],
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
  });
  assert.equal(timedOutRoute.route, "NO_ACTION");

  // 3. Non-ACTIVE commitment (already FINAL) returns NO_ACTION
  const finalRoute = classifyCommitmentReviewRoute({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: { ...active, state: "FINAL", outcome: "PASS" },
    chainNow: active.cutoffAt - 10,
    submissions: [validSubmission],
    milestones: [passedMilestone],
    decisions: [],
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
  });
  assert.equal(finalRoute.route, "NO_ACTION");

  // 4. Quiz below threshold routes to MENTOR_QUEUE with unlock_retake_or_fail before cutoff
  const belowSubmission: ReviewSubmissionRecord = {
    ...validSubmission,
    quizScore: 1,
    quizPassed: false,
  };
  const failedMilestone: ReviewMilestoneRecord = {
    ...passedMilestone,
    status: "FAILED",
    score: 1,
  };
  const belowRoute = classifyCommitmentReviewRoute({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: active.cutoffAt - 30,
    submissions: [belowSubmission],
    milestones: [failedMilestone],
    decisions: [],
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
  });
  assert.equal(belowRoute.route, "MENTOR_QUEUE");
  if (belowRoute.route === "MENTOR_QUEUE") {
    assert.equal(belowRoute.item.queueReason, "QUIZ_BELOW_THRESHOLD");
    assert.equal(belowRoute.item.suggestedAction, "unlock_retake_or_fail");
  }

  // 5. APPEALED commitment before appealReviewDueAt routes to MENTOR_QUEUE (resolve_appeal)
  const appealedRoute = classifyCommitmentReviewRoute({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: {
      ...active,
      state: "APPEALED",
      appealReviewDueAt: active.reviewDueAt + cohort.appealReviewSeconds,
    },
    chainNow: active.reviewDueAt + 60,
    submissions: [belowSubmission],
    milestones: [failedMilestone],
    decisions: [],
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
  });
  assert.equal(appealedRoute.route, "MENTOR_QUEUE");
  if (appealedRoute.route === "MENTOR_QUEUE") {
    assert.equal(appealedRoute.item.queueReason, "APPEAL_REVIEW_REQUIRED");
    assert.equal(appealedRoute.item.suggestedAction, "resolve_appeal");
  }

  // 6. Wrong verifier keypair skips auto-pass safely even on an eligible quiz-only commitment
  const subStore = new MemorySubmissionStore();
  const chain = new FakeChainClient(cohort, active.cutoffAt - 120);
  chain.commitments.set(wallet.address, active);
  const subRes = await recordLearnerSubmission(chain, subStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: FAILING_ANSWERS_1_OF_3 },
    config: {
      ...fixture.config,
      course: { ...fixture.config.course, courseId: QUIZ_ONLY_COURSE_CONFIG.courseId },
    },
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    now: new Date((active.cutoffAt - 120) * 1000),
  });
  assert.equal(subRes.ok, true);
  subStore.unlockRetake(active.address);
  const retakeRes = await recordLearnerSubmission(chain, subStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: PASSING_ANSWERS_2_OF_3 },
    config: {
      ...fixture.config,
      course: { ...fixture.config.course, courseId: QUIZ_ONLY_COURSE_CONFIG.courseId },
    },
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    now: new Date((active.cutoffAt - 60) * 1000),
  });
  assert.equal(retakeRes.ok, true);

  const wrongVerifierStore = new MemoryAutoPassStore(
    subStore,
    new Date((active.cutoffAt - 30) * 1000),
  );
  const wrongVerifierResult = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: active.cutoffAt - 30,
    cycleNow: new Date((active.cutoffAt - 30) * 1000),
    store: wrongVerifierStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: createTestWallet().address,
    sendRecordPass: async () => {
      throw new Error("Must never send tx when verifier wallet mismatches cohort policy");
    },
  });
  assert.equal(wrongVerifierResult.outcome, "SKIPPED");
  assert.equal(wrongVerifierStore.decisions.length, 0);
});
