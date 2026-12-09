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
  DEFAULT_PENDING_DECISION_STALE_SECONDS,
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
    pendingStaleSeconds?: number;
    now?: Date;
  }): Promise<{ decisionId: string; claimToken: string } | null> {
    const now = params.now ?? this.nowClock;
    const staleMs = Math.max(
      1,
      Math.floor(params.pendingStaleSeconds ?? DEFAULT_PENDING_DECISION_STALE_SECONDS),
    ) * 1000;

    const existingConfirmed = this.decisions.find(
      (d) =>
        d.commitmentAddress === params.commitmentAddress &&
        d.action === "RECORD_PASS" &&
        d.txStatus === "CONFIRMED",
    );
    if (existingConfirmed) {
      return null;
    }

    const existingPending = this.decisions.find(
      (d) =>
        d.commitmentAddress === params.commitmentAddress &&
        d.action === "RECORD_PASS" &&
        d.txStatus === "PENDING",
    );
    if (existingPending) {
      const ageMs = now.getTime() - existingPending.updatedAt.getTime();
      if (ageMs < staleMs) {
        return null;
      }
      existingPending.submissionId = params.submissionId;
      existingPending.reason = params.reason;
      existingPending.updatedAt = new Date(now.getTime());
      return {
        decisionId: existingPending.id,
        claimToken: existingPending.updatedAt.toISOString(),
      };
    }

    const existingFailed = [...this.decisions]
      .reverse()
      .find(
        (d) =>
          d.commitmentAddress === params.commitmentAddress &&
          d.action === "RECORD_PASS" &&
          d.txStatus === "FAILED",
      );
    if (existingFailed) {
      existingFailed.submissionId = params.submissionId;
      existingFailed.reason = params.reason;
      existingFailed.txStatus = "PENDING";
      existingFailed.updatedAt = new Date(now.getTime());
      return {
        decisionId: existingFailed.id,
        claimToken: existingFailed.updatedAt.toISOString(),
      };
    }

    const createdAt = new Date(now.getTime());
    const created: ReviewDecisionRecord = {
      id: randomUUID(),
      commitmentAddress: params.commitmentAddress,
      submissionId: params.submissionId,
      action: "RECORD_PASS",
      outcome: "PASS",
      txStatus: "PENDING",
      txSignature: null,
      reason: params.reason,
      updatedAt: createdAt,
    };
    this.decisions.push(created);
    return { decisionId: created.id, claimToken: createdAt.toISOString() };
  }

  async markDecisionResult(
    decisionId: string,
    txStatus: "CONFIRMED" | "FAILED",
    txSignature: string | null,
    expectedClaimToken?: string,
  ): Promise<boolean> {
    const target = this.decisions.find((d) => d.id === decisionId);
    if (!target) return false;
    if (txStatus === "CONFIRMED") {
      if (target.txStatus === "CONFIRMED" && (target.txSignature || !txSignature)) {
        return false;
      }
      target.txStatus = "CONFIRMED";
      target.updatedAt = new Date(this.nowClock.getTime());
      if (txSignature) target.txSignature = txSignature;
      return true;
    }
    if (target.txStatus !== "PENDING") {
      return false;
    }
    if (expectedClaimToken && target.updatedAt.toISOString() !== expectedClaimToken) {
      return false;
    }
    target.txStatus = "FAILED";
    target.updatedAt = new Date(this.nowClock.getTime());
    return true;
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
    if (existing?.status === "CONFIRMED") {
      if (status === "CONFIRMED" && !existing.txSignature && txSignature) {
        this.jobs.set(key, { ...existing, txSignature, updatedAt: new Date(this.nowClock.getTime()) });
      }
      return;
    }
    this.jobs.set(key, {
      status,
      attempts: (existing?.attempts ?? 0) + attemptIncrement,
      updatedAt: new Date(this.nowClock.getTime()),
      txSignature: txSignature ?? existing?.txSignature ?? null,
      lastError,
    });
  }
}

test("Worker auto-pass triggers record_pass once for quiz-only course and retries safely without duplicating decisions", async (t) => {
  const fixture = createTestCohortAndConfig();
  const cohort = { ...fixture.cohort, rubricVersion: "batch5-quiz-only-v1" };
  const config = fixture.config;
  const previous = process.env.LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS;
  t.after(() => {
    if (previous === undefined) delete process.env.LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS;
    else process.env.LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS = previous;
  });
  delete process.env.LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS;
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const submitAtSec = active.cutoffAt - 120;
  const submitTime = new Date(submitAtSec * 1000);

  const chain = new FakeChainClient(cohort, submitAtSec);
  chain.commitments.set(wallet.address, active);
  const submissionStore = new MemorySubmissionStore();

  const request = {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: PASSING_ANSWERS_3_OF_3 },
    config,
    now: submitTime,
  };
  const disabled = await recordLearnerSubmission(chain, submissionStore, request);
  assert.equal(disabled.status, 503);
  process.env.LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS = createTestWallet().address;
  const wrongCohort = await recordLearnerSubmission(chain, submissionStore, request);
  assert.equal(wrongCohort.status, 503);
  process.env.LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS = cohort.cohortAddress;
  const submitRes = await recordLearnerSubmission(chain, submissionStore, request);
  assert.equal(submitRes.ok, true);

  const autoPassStore = new MemoryAutoPassStore(submissionStore, submitTime);
  const sentReceivedAt: number[] = [];

  // Cycle 1: transient RPC outage exhausts 3 retries -> 1 FAILED decision row created, 1 submission row intact
  const cycle1 = await processCommitmentReview({
    courseId: config.course.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 10,
    cycleNow: submitTime,
    store: autoPassStore,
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
    courseId: config.course.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 20,
    cycleNow: insideCooldown,
    store: autoPassStore,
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
    courseId: config.course.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 125,
    cycleNow: afterCooldown,
    store: autoPassStore,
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
    courseId: config.course.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 130,
    cycleNow: new Date(afterCooldown.getTime() + 5000),
    store: autoPassStore,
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

test("Crash recovery: stale PENDING before tx send retries cleanly, and post-send crash reconciles from chain", async () => {
  const fixture = createTestCohortAndConfig();
  const cohort = { ...fixture.cohort, rubricVersion: QUIZ_ONLY_COURSE_CONFIG.rubricVersion };
  const config = {
    ...fixture.config,
    course: { ...fixture.config.course, courseId: QUIZ_ONLY_COURSE_CONFIG.courseId },
  };
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const submitAtSec = active.cutoffAt - 300;
  const submitTime = new Date(submitAtSec * 1000);

  const chain = new FakeChainClient(cohort, submitAtSec);
  chain.commitments.set(wallet.address, active);
  const submissionStore = new MemorySubmissionStore();
  const subRes = await recordLearnerSubmission(chain, submissionStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: PASSING_ANSWERS_3_OF_3 },
    config,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    now: submitTime,
  });
  assert.equal(subRes.ok, true);
  if (!subRes.ok) return;

  // Case A: Worker crashed AFTER inserting PENDING decision and BEFORE sending tx.
  const storeCrashBeforeSend = new MemoryAutoPassStore(submissionStore, submitTime);
  const orphanedId = randomUUID();
  storeCrashBeforeSend.decisions.push({
    id: orphanedId,
    commitmentAddress: active.address,
    submissionId: subRes.data.submissionId,
    action: "RECORD_PASS",
    outcome: "PASS",
    txStatus: "PENDING",
    txSignature: null,
    reason: "Auto-pass before crash",
    updatedAt: submitTime,
  });

  // 15s later (still within 60s stale window): treated as in-flight -> SKIPPED (no race).
  const freshCheck = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 15,
    cycleNow: new Date(submitTime.getTime() + 15_000),
    store: storeCrashBeforeSend,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => {
      throw new Error("Should not send while PENDING row is still fresh");
    },
  });
  assert.equal(freshCheck.outcome, "SKIPPED");

  // 65s later (past 60s stale window, chain still ACTIVE): reuses orphaned row and confirms PASS.
  const staleNow = new Date(submitTime.getTime() + 65_000);
  storeCrashBeforeSend.nowClock = staleNow;
  let sentCount = 0;
  const recovered = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 65,
    cycleNow: staleNow,
    store: storeCrashBeforeSend,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async (receivedAtSec) => {
      sentCount += 1;
      assert.equal(receivedAtSec, submitAtSec);
      return "tx-recovered-after-crash";
    },
  });
  assert.equal(recovered.outcome, "CONFIRMED");
  if (recovered.outcome !== "CONFIRMED") return;
  assert.equal(sentCount, 1);
  assert.equal(recovered.decisionId, orphanedId);
  assert.equal(storeCrashBeforeSend.decisions.length, 1);
  assert.equal(storeCrashBeforeSend.decisions[0].txStatus, "CONFIRMED");
  assert.equal(storeCrashBeforeSend.decisions[0].txSignature, "tx-recovered-after-crash");

  // Case B: Worker crashed AFTER on-chain record_pass succeeded, BEFORE updating DB from PENDING.
  const storeCrashAfterSend = new MemoryAutoPassStore(submissionStore, submitTime);
  const afterSendId = randomUUID();
  storeCrashAfterSend.decisions.push({
    id: afterSendId,
    commitmentAddress: active.address,
    submissionId: subRes.data.submissionId,
    action: "RECORD_PASS",
    outcome: "PASS",
    txStatus: "PENDING",
    txSignature: null,
    reason: "Auto-pass landed on-chain before crash",
    updatedAt: submitTime,
  });

  const reconciled = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: { ...active, state: "FINAL", outcome: "PASS" },
    chainNow: submitAtSec + 5,
    cycleNow: new Date(submitTime.getTime() + 5_000),
    store: storeCrashAfterSend,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => {
      throw new Error("Must NOT resend tx when chain already confirmed FINAL PASS");
    },
  });
  assert.equal(reconciled.outcome, "RECONCILED_CONFIRMED");
  if (reconciled.outcome === "RECONCILED_CONFIRMED") {
    assert.equal(reconciled.decisionId, afterSendId);
  }
  assert.equal(storeCrashAfterSend.decisions[0].txStatus, "CONFIRMED");
  assert.equal(storeCrashAfterSend.jobs.get(`${active.address}:RECORD_PASS`)?.status, "CONFIRMED");

  // Case C: Legacy audit trail with multiple historical FAILED RECORD_PASS rows is preserved.
  const legacyStore = new MemoryAutoPassStore(submissionStore, submitTime);
  const oldFailed1 = randomUUID();
  const oldFailed2 = randomUUID();
  legacyStore.decisions.push(
    {
      id: oldFailed1,
      commitmentAddress: active.address,
      submissionId: subRes.data.submissionId,
      action: "RECORD_PASS",
      outcome: "PASS",
      txStatus: "FAILED",
      txSignature: null,
      reason: "Legacy retry 1",
      updatedAt: new Date(submitTime.getTime() - 120_000),
    },
    {
      id: oldFailed2,
      commitmentAddress: active.address,
      submissionId: subRes.data.submissionId,
      action: "RECORD_PASS",
      outcome: "PASS",
      txStatus: "FAILED",
      txSignature: null,
      reason: "Legacy retry 2",
      updatedAt: new Date(submitTime.getTime() - 60_000),
    },
  );
  const legacyRecovered = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 20,
    cycleNow: new Date(submitTime.getTime() + 20_000),
    store: legacyStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => "tx-legacy-audit-preserved",
  });
  assert.equal(legacyRecovered.outcome, "CONFIRMED");
  if (legacyRecovered.outcome === "CONFIRMED") {
    assert.equal(legacyRecovered.decisionId, oldFailed2);
  }
  // Earlier historical FAILED audit row stays untouched while latest row transitions to CONFIRMED.
  assert.equal(legacyStore.decisions.length, 2);
  assert.equal(legacyStore.decisions[0].id, oldFailed1);
  assert.equal(legacyStore.decisions[0].txStatus, "FAILED");
  assert.equal(legacyStore.decisions[1].id, oldFailed2);
  assert.equal(legacyStore.decisions[1].txStatus, "CONFIRMED");
});

test("Concurrent PENDING takeover is atomic and a losing process cannot downgrade CONFIRMED to FAILED", async () => {
  const fixture = createTestCohortAndConfig();
  const cohort = { ...fixture.cohort, rubricVersion: QUIZ_ONLY_COURSE_CONFIG.rubricVersion };
  const config = {
    ...fixture.config,
    course: { ...fixture.config.course, courseId: QUIZ_ONLY_COURSE_CONFIG.courseId },
  };
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const submitAtSec = active.cutoffAt - 400;
  const submitTime = new Date(submitAtSec * 1000);

  const chain = new FakeChainClient(cohort, submitAtSec);
  chain.commitments.set(wallet.address, active);
  const submissionStore = new MemorySubmissionStore();
  const subRes = await recordLearnerSubmission(chain, submissionStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: PASSING_ANSWERS_3_OF_3 },
    config,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    now: submitTime,
  });
  assert.equal(subRes.ok, true);
  if (!subRes.ok) return;

  // Case 1: Two workers simultaneously race to take over the same stale PENDING row.
  const raceStore = new MemoryAutoPassStore(submissionStore, submitTime);
  const staleId = randomUUID();
  raceStore.decisions.push({
    id: staleId,
    commitmentAddress: active.address,
    submissionId: subRes.data.submissionId,
    action: "RECORD_PASS",
    outcome: "PASS",
    txStatus: "PENDING",
    txSignature: null,
    reason: "Stale PENDING before concurrent takeover",
    updatedAt: submitTime,
  });

  const takeoverNow = new Date(submitTime.getTime() + 65_000);
  raceStore.nowClock = takeoverNow;
  let txSendCount = 0;

  const [workerA, workerB] = await Promise.all([
    processCommitmentReview({
      courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
      cohort,
      commitment: active,
      chainNow: submitAtSec + 65,
      cycleNow: takeoverNow,
      store: raceStore,
      gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
      verifierWallet: cohort.verifier,
      sendRecordPass: async () => {
        txSendCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return "tx-atomic-winner";
      },
    }),
    processCommitmentReview({
      courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
      cohort,
      commitment: active,
      chainNow: submitAtSec + 65,
      cycleNow: takeoverNow,
      store: raceStore,
      gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
      verifierWallet: cohort.verifier,
      sendRecordPass: async () => {
        txSendCount += 1;
        throw new Error("Solana rejected duplicate record_pass");
      },
    }),
  ]);

  assert.equal(txSendCount, 1);
  const outcomes = [workerA.outcome, workerB.outcome].sort();
  assert.deepEqual(outcomes, ["CONFIRMED", "SKIPPED"]);
  assert.equal(raceStore.decisions.length, 1);
  assert.equal(raceStore.decisions[0].id, staleId);
  assert.equal(raceStore.decisions[0].txStatus, "CONFIRMED");
  assert.equal(raceStore.decisions[0].txSignature, "tx-atomic-winner");
  assert.equal(raceStore.jobs.get(`${active.address}:RECORD_PASS`)?.status, "CONFIRMED");

  // Case 2: Process A claimed at t=0, stalled past stale window; Process B took over at t=65s
  // and confirmed PASS on-chain. When Process A wakes up at t=70s and its duplicate tx fails,
  // it must NOT downgrade CONFIRMED -> FAILED in review_decisions or settlement_jobs.
  const stallStore = new MemoryAutoPassStore(submissionStore, submitTime);
  let releaseWorkerA!: () => void;
  const workerAGate = new Promise<void>((resolve) => {
    releaseWorkerA = resolve;
  });

  const workerAPromise = processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 1,
    cycleNow: submitTime,
    store: stallStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => {
      await workerAGate;
      throw new Error("Custom program error: commitment is not ACTIVE");
    },
    retryOptions: { maxAttempts: 1, sleep: async () => {} },
  });

  // Yield until Worker A has persisted its PENDING claim and is awaiting workerAGate.
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(stallStore.decisions.length, 1);
  assert.equal(stallStore.decisions[0].txStatus, "PENDING");
  const sharedDecisionId = stallStore.decisions[0].id;

  // At t=65s, Worker B legitimately takes over the stale PENDING row and confirms on-chain.
  const workerBNow = new Date(submitTime.getTime() + 65_000);
  stallStore.nowClock = workerBNow;
  const workerBResult = await processCommitmentReview({
    courseId: QUIZ_ONLY_COURSE_CONFIG.courseId,
    cohort,
    commitment: active,
    chainNow: submitAtSec + 65,
    cycleNow: workerBNow,
    store: stallStore,
    gradingConfig: QUIZ_ONLY_COURSE_CONFIG,
    verifierWallet: cohort.verifier,
    sendRecordPass: async () => "tx-worker-b-confirmed",
  });
  assert.equal(workerBResult.outcome, "CONFIRMED");
  assert.equal(stallStore.decisions[0].txStatus, "CONFIRMED");
  assert.equal(stallStore.decisions[0].txSignature, "tx-worker-b-confirmed");

  // At t=70s, stalled Worker A wakes up and its duplicate tx fails on-chain.
  stallStore.nowClock = new Date(submitTime.getTime() + 70_000);
  releaseWorkerA();
  const workerAResult = await workerAPromise;
  assert.equal(workerAResult.outcome, "SKIPPED");

  // Database state remains CONFIRMED in both review_decisions and settlement_jobs.
  assert.equal(stallStore.decisions[0].id, sharedDecisionId);
  assert.equal(stallStore.decisions[0].txStatus, "CONFIRMED");
  assert.equal(stallStore.decisions[0].txSignature, "tx-worker-b-confirmed");
  const finalJob = stallStore.jobs.get(`${active.address}:RECORD_PASS`);
  assert.equal(finalJob?.status, "CONFIRMED");
  assert.equal(finalJob?.txSignature, "tx-worker-b-confirmed");
  assert.equal(finalJob?.lastError, null);

  // Direct store safety check: even unguarded FAILED writes cannot downgrade CONFIRMED.
  const downgraded = await stallStore.markDecisionResult(sharedDecisionId, "FAILED", null);
  assert.equal(downgraded, false);
  await stallStore.recordJob(active.address, "RECORD_PASS", "FAILED", null, "late error", 1);
  assert.equal(stallStore.decisions[0].txStatus, "CONFIRMED");
  assert.equal(stallStore.jobs.get(`${active.address}:RECORD_PASS`)?.status, "CONFIRMED");
  assert.equal(stallStore.jobs.get(`${active.address}:RECORD_PASS`)?.lastError, null);
});
