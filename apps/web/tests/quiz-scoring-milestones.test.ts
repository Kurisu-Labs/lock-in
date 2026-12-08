import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  type CourseGradingConfig,
  SOLANA_FOUNDATIONS_GRADING_CONFIG,
  evaluateSubmissionMilestones,
} from "../lib/server/course-grading";
import {
  MemorySubmissionStore,
  recordLearnerSubmission,
} from "../lib/server/submission-service";
import {
  FakeChainClient,
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

const QUIZ_ONLY_THRESHOLD_2_CONFIG: CourseGradingConfig = {
  ...SOLANA_FOUNDATIONS_GRADING_CONFIG,
  courseId: "11111111-2222-4333-8444-555555555555",
  rubricVersion: "quiz-only-v1",
  passingScore: 2,
  totalQuestions: 3,
  requiresArtifact: false,
  milestones: [{ key: "graded-quiz", kind: "QUIZ", required: true }],
};

const ANSWERS_1_OF_3 = [
  { questionId: "account-owner", optionId: "program-id" },
  { questionId: "token-balance-check", optionId: "memo-text" },
  { questionId: "escrow-recovery", optionId: "slashed" },
];

const ANSWERS_2_OF_3 = [
  { questionId: "account-owner", optionId: "program-id" },
  { questionId: "token-balance-check", optionId: "token-balances" },
  { questionId: "escrow-recovery", optionId: "slashed" },
];

const ANSWERS_3_OF_3 = [
  { questionId: "account-owner", optionId: "program-id" },
  { questionId: "token-balance-check", optionId: "token-balances" },
  { questionId: "escrow-recovery", optionId: "manual-claim" },
];

test("New submissions require a grading config for the exact course and cohort rubric version", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const now = new Date((active.cutoffAt - 100) * 1000);
  const store = new MemorySubmissionStore();

  for (const [rubricVersion, courseId] of [
    ["unregistered-rubric", config.course.courseId],
    [cohort.rubricVersion, "11111111-2222-4333-8444-555555555555"],
  ]) {
    const chain = new FakeChainClient({ ...cohort, rubricVersion }, active.lockedAt + 60);
    chain.commitments.set(wallet.address, active);
    const result = await recordLearnerSubmission(chain, store, {
      wallet: wallet.address,
      idempotencyKey: randomUUID(),
      body: { answers: ANSWERS_3_OF_3 },
      config: { ...config, course: { ...config.course, courseId } },
      now,
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    if (!result.ok) assert.equal(result.code, "TEMPORARILY_UNAVAILABLE");
  }
  assert.equal(store.rows.length, 0);
  assert.equal(store.milestones.length, 0);
});

test("A saved receipt can be replayed when its grading options are no longer available", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const chain = new FakeChainClient(cohort, active.lockedAt + 60);
  chain.commitments.set(wallet.address, active);
  const store = new MemorySubmissionStore();
  const request = {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: ANSWERS_3_OF_3 },
    config,
    now: new Date((active.cutoffAt - 100) * 1000),
  };
  const first = await recordLearnerSubmission(chain, store, request);
  assert.equal(first.ok, true);
  if (!first.ok) return;

  const replay = await recordLearnerSubmission(chain, store, {
    ...request,
    gradingConfig: {
      ...SOLANA_FOUNDATIONS_GRADING_CONFIG,
      validOptions: new Map(),
    },
  });
  assert.deepEqual(replay, { ok: true, status: 200, data: first.data });
  assert.equal(store.rows.length, 1);
});

test("Quiz scoring thresholds: below, at, and above passingScore on quiz-only config", async () => {
  const fixture = createTestCohortAndConfig();
  const cohort = { ...fixture.cohort, rubricVersion: QUIZ_ONLY_THRESHOLD_2_CONFIG.rubricVersion };
  const config = {
    ...fixture.config,
    course: { ...fixture.config.course, courseId: QUIZ_ONLY_THRESHOLD_2_CONFIG.courseId },
  };
  const baseNow = new Date((cohort.courseDeadlineAt - 120) * 1000);

  // 1. Below threshold (1 < 2) -> FAILED, not ready for auto-pass
  const walletBelow = createTestWallet();
  const activeBelow = createActiveCommitment(cohort, walletBelow.address);
  const chain = new FakeChainClient(cohort, activeBelow.lockedAt + 60);
  chain.commitments.set(walletBelow.address, activeBelow);
  const store = new MemorySubmissionStore();

  const belowRes = await recordLearnerSubmission(chain, store, {
    wallet: walletBelow.address,
    idempotencyKey: randomUUID(),
    body: { answers: ANSWERS_1_OF_3 },
    config,
    gradingConfig: QUIZ_ONLY_THRESHOLD_2_CONFIG,
    now: baseNow,
  });
  assert.equal(belowRes.ok, true);
  if (!belowRes.ok) return;
  assert.equal(belowRes.status, 201);
  assertMatchesOpenApiSchema("SubmissionReceipt", belowRes.data);

  const belowRow = store.rows.find((r) => r.id === belowRes.data.submissionId);
  assert.ok(belowRow);
  assert.equal(belowRow.quizScore, 1);
  assert.equal(belowRow.quizTotal, 3);
  assert.equal(belowRow.quizPassingScore, 2);
  assert.equal(belowRow.quizPassed, false);
  const belowMilestones = store.listMilestonesByCommitment(activeBelow.address);
  assert.equal(belowMilestones.length, 1);
  assert.equal(belowMilestones[0].milestoneKey, "graded-quiz");
  assert.equal(belowMilestones[0].status, "FAILED");
  assert.equal(belowMilestones[0].score, 1);
  assert.equal(belowMilestones[0].passingScore, 2);
  assert.equal(belowMilestones[0].latestSubmissionId, belowRes.data.submissionId);

  const belowEval = evaluateSubmissionMilestones(
    ANSWERS_1_OF_3,
    null,
    QUIZ_ONLY_THRESHOLD_2_CONFIG,
    baseNow,
  );
  assert.equal(belowEval.quiz.passed, false);
  assert.equal(belowEval.readyForAutoPass, false);

  // 2. Exactly at threshold (2 === 2) -> PASSED, ready for auto-pass on quiz-only course
  const walletAt = createTestWallet();
  const activeAt = createActiveCommitment(cohort, walletAt.address);
  chain.commitments.set(walletAt.address, activeAt);

  const atRes = await recordLearnerSubmission(chain, store, {
    wallet: walletAt.address,
    idempotencyKey: randomUUID(),
    body: { answers: ANSWERS_2_OF_3 },
    config,
    gradingConfig: QUIZ_ONLY_THRESHOLD_2_CONFIG,
    now: baseNow,
  });
  assert.equal(atRes.ok, true);
  if (!atRes.ok) return;
  assert.equal(atRes.status, 201);
  assertMatchesOpenApiSchema("SubmissionReceipt", atRes.data);

  const atRow = store.rows.find((r) => r.id === atRes.data.submissionId);
  assert.ok(atRow);
  assert.equal(atRow.quizScore, 2);
  assert.equal(atRow.quizTotal, 3);
  assert.equal(atRow.quizPassingScore, 2);
  assert.equal(atRow.quizPassed, true);
  const atMilestones = store.listMilestonesByCommitment(activeAt.address);
  assert.equal(atMilestones.length, 1);
  assert.equal(atMilestones[0].status, "PASSED");
  assert.equal(atMilestones[0].score, 2);
  assert.equal(atMilestones[0].latestSubmissionId, atRes.data.submissionId);

  const atEval = evaluateSubmissionMilestones(
    ANSWERS_2_OF_3,
    null,
    QUIZ_ONLY_THRESHOLD_2_CONFIG,
    baseNow,
  );
  assert.equal(atEval.quiz.passed, true);
  assert.equal(atEval.readyForAutoPass, true);

  // 3. Above threshold (3 > 2) -> PASSED, ready for auto-pass on quiz-only course
  const walletAbove = createTestWallet();
  const activeAbove = createActiveCommitment(cohort, walletAbove.address);
  chain.commitments.set(walletAbove.address, activeAbove);

  const aboveRes = await recordLearnerSubmission(chain, store, {
    wallet: walletAbove.address,
    idempotencyKey: randomUUID(),
    body: { answers: ANSWERS_3_OF_3 },
    config,
    gradingConfig: QUIZ_ONLY_THRESHOLD_2_CONFIG,
    now: baseNow,
  });
  assert.equal(aboveRes.ok, true);
  if (!aboveRes.ok) return;
  assert.equal(aboveRes.status, 201);
  assertMatchesOpenApiSchema("SubmissionReceipt", aboveRes.data);

  const aboveRow = store.rows.find((r) => r.id === aboveRes.data.submissionId);
  assert.ok(aboveRow);
  assert.equal(aboveRow.quizScore, 3);
  assert.equal(aboveRow.quizPassed, true);
  const aboveMilestones = store.listMilestonesByCommitment(activeAbove.address);
  assert.equal(aboveMilestones[0].status, "PASSED");
  assert.equal(aboveMilestones[0].score, 3);

  const aboveEval = evaluateSubmissionMilestones(
    ANSWERS_3_OF_3,
    null,
    QUIZ_ONLY_THRESHOLD_2_CONFIG,
    baseNow,
  );
  assert.equal(aboveEval.quiz.passed, true);
  assert.equal(aboveEval.readyForAutoPass, true);
});

test("Solana Foundations keeps artifact milestone in mentor review even when quiz passes 3/3", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const chain = new FakeChainClient(cohort, active.lockedAt + 60);
  chain.commitments.set(wallet.address, active);
  const store = new MemorySubmissionStore();
  const now = new Date((active.cutoffAt - 100) * 1000);

  // Full 3/3 quiz + artifact URL -> quiz PASSED, artifact PENDING_REVIEW (never auto-passed)
  const submitRes = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: {
      answers: ANSWERS_3_OF_3,
      artifactUrl: "https://docs.google.com/document/d/example-proof/edit",
    },
    config,
    now,
  });
  assert.equal(submitRes.ok, true);
  if (!submitRes.ok) return;
  assert.equal(submitRes.status, 201);
  assertMatchesOpenApiSchema("SubmissionReceipt", submitRes.data);

  // Receipt stays strictly OpenAPI compliant (no score leakage in response)
  assert.deepEqual(Object.keys(submitRes.data).sort(), ["attempt", "receivedAt", "submissionId"]);

  const milestones = store.listMilestonesByCommitment(active.address);
  assert.equal(milestones.length, 2);
  const quizMilestone = milestones.find((m) => m.milestoneKey === "graded-quiz");
  const artifactMilestone = milestones.find((m) => m.milestoneKey === "account-lookup-artifact");
  assert.ok(quizMilestone);
  assert.ok(artifactMilestone);
  assert.equal(quizMilestone.status, "PASSED");
  assert.equal(quizMilestone.score, 3);
  assert.equal(quizMilestone.maxScore, 3);
  assert.equal(quizMilestone.passingScore, 3);
  assert.equal(artifactMilestone.status, "PENDING_REVIEW");
  assert.equal(artifactMilestone.score, null);
  assert.equal(artifactMilestone.latestSubmissionId, submitRes.data.submissionId);

  const evalWithArtifact = evaluateSubmissionMilestones(
    ANSWERS_3_OF_3,
    "https://docs.google.com/document/d/example-proof/edit",
    SOLANA_FOUNDATIONS_GRADING_CONFIG,
    now,
  );
  assert.equal(evalWithArtifact.quiz.passed, true);
  assert.equal(evalWithArtifact.readyForAutoPass, false);

  // Omitting required artifact marks artifact milestone FAILED (never auto-passed)
  const evalNoArtifact = evaluateSubmissionMilestones(
    ANSWERS_3_OF_3,
    null,
    SOLANA_FOUNDATIONS_GRADING_CONFIG,
    now,
  );
  const missingArtifactMilestone = evalNoArtifact.milestones.find(
    (m) => m.milestoneKey === "account-lookup-artifact",
  );
  assert.equal(missingArtifactMilestone?.status, "FAILED");
  assert.equal(evalNoArtifact.readyForAutoPass, false);
});

test("Milestones & scores respect idempotent replay, conflict, late cutoff, and retake updates", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const chain = new FakeChainClient(cohort, active.lockedAt + 60);
  chain.commitments.set(wallet.address, active);
  const store = new MemorySubmissionStore();

  // 1. Late submission (exact cutoff second and past cutoff) writes ZERO submissions or milestones
  const lateExact = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: ANSWERS_3_OF_3, artifactUrl: "https://example.test/late" },
    config,
    now: new Date(active.cutoffAt * 1000),
  });
  assert.equal(lateExact.ok, false);
  if (!lateExact.ok) {
    assert.equal(lateExact.status, 409);
    assert.equal(lateExact.code, "SUBMISSION_CLOSED");
  }
  assert.equal(store.rows.length, 0);
  assert.equal(store.milestones.length, 0);

  // 2. Attempt 1 scores below threshold (1/3) -> milestones recorded as FAILED / PENDING_REVIEW
  const key1 = randomUUID();
  const attempt1Res = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: key1,
    body: { answers: ANSWERS_1_OF_3, artifactUrl: "https://example.test/attempt-1" },
    config,
    now: new Date((active.cutoffAt - 200) * 1000),
  });
  assert.equal(attempt1Res.ok, true);
  if (!attempt1Res.ok) return;
  assert.equal(attempt1Res.status, 201);
  assert.equal(attempt1Res.data.attempt, 1);

  // 3. Replay with same Idempotency-Key + equivalent payload (reordered answers, AFTER cutoff) -> 200 same receipt, no extra rows
  const replayRes = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: key1,
    body: {
      answers: [...ANSWERS_1_OF_3].reverse(),
      artifactUrl: "https://example.test/attempt-1",
    },
    config,
    now: new Date((active.cutoffAt + 600) * 1000),
  });
  assert.equal(replayRes.ok, true);
  if (replayRes.ok) {
    assert.equal(replayRes.status, 200);
    assert.deepEqual(replayRes.data, attempt1Res.data);
  }
  assert.equal(store.rows.length, 1);
  assert.equal(store.listMilestonesByCommitment(active.address).length, 2);

  // 4. Same Idempotency-Key with different payload -> 409 IDEMPOTENCY_CONFLICT, stored score untouched
  const conflictRes = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: key1,
    body: { answers: ANSWERS_3_OF_3, artifactUrl: "https://example.test/attempt-1" },
    config,
    now: new Date((active.cutoffAt - 150) * 1000),
  });
  assert.equal(conflictRes.ok, false);
  if (!conflictRes.ok) {
    assert.equal(conflictRes.status, 409);
    assert.equal(conflictRes.code, "IDEMPOTENCY_CONFLICT");
  }
  assert.equal(store.rows[0].quizScore, 1);
  assert.equal(
    store.listMilestonesByCommitment(active.address).find((m) => m.milestoneKey === "graded-quiz")
      ?.status,
    "FAILED",
  );

  // 5. Retake blocked before unlock; after unlock, Attempt 2 (3/3) updates milestone to PASSED while keeping Attempt 1 history
  const blockedRetake = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: ANSWERS_3_OF_3, artifactUrl: "https://example.test/attempt-2" },
    config,
    now: new Date((active.cutoffAt - 100) * 1000),
  });
  assert.equal(blockedRetake.ok, false);
  if (!blockedRetake.ok) assert.equal(blockedRetake.code, "RETAKE_NOT_AVAILABLE");

  store.unlockRetake(active.address);
  const attempt2Res = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: { answers: ANSWERS_3_OF_3, artifactUrl: "https://example.test/attempt-2" },
    config,
    now: new Date((active.cutoffAt - 50) * 1000),
  });
  assert.equal(attempt2Res.ok, true);
  if (!attempt2Res.ok) return;
  assert.equal(attempt2Res.status, 201);
  assert.equal(attempt2Res.data.attempt, 2);

  // Historical Attempt 1 keeps 1/3 FAILED; Attempt 2 stores 3/3 PASSED; milestone upserts to latest Attempt 2
  assert.equal(store.rows.length, 2);
  assert.equal(store.rows[0].quizScore, 1);
  assert.equal(store.rows[0].quizPassed, false);
  assert.equal(store.rows[1].quizScore, 3);
  assert.equal(store.rows[1].quizPassed, true);

  const updatedMilestones = store.listMilestonesByCommitment(active.address);
  assert.equal(updatedMilestones.length, 2);
  const quizMilestone = updatedMilestones.find((m) => m.milestoneKey === "graded-quiz");
  const artifactMilestone = updatedMilestones.find(
    (m) => m.milestoneKey === "account-lookup-artifact",
  );
  assert.equal(quizMilestone?.status, "PASSED");
  assert.equal(quizMilestone?.score, 3);
  assert.equal(quizMilestone?.latestSubmissionId, attempt2Res.data.submissionId);
  assert.equal(artifactMilestone?.status, "PENDING_REVIEW");
  assert.equal(artifactMilestone?.latestSubmissionId, attempt2Res.data.submissionId);
});
