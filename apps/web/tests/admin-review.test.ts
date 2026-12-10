import assert from "node:assert/strict";
import test from "node:test";
import type { Connection, SignatureStatus } from "@solana/web3.js";
import { NextRequest } from "next/server";
import { POST } from "../app/v1/admin/learn/reviews/[wallet]/actions/route";
import { GET } from "../app/v1/admin/learn/reviews/route";
import {
  getAdminReviewEligibility,
  observeAdminReviewTransaction,
  parseAdminReviewAction,
} from "../lib/server/admin-review";
import { SOLANA_FOUNDATIONS_GRADING_CONFIG } from "../lib/server/course-grading";
import type { ClassifyReviewRouteInput } from "../lib/server/review-routing";
import { createActiveCommitment, createTestCohortAndConfig, createTestWallet } from "./helpers";

function reviewInput(): ClassifyReviewRouteInput {
  const { cohort, config } = createTestCohortAndConfig();
  cohort.rubricVersion = SOLANA_FOUNDATIONS_GRADING_CONFIG.rubricVersion;
  const commitment = createActiveCommitment(cohort, createTestWallet().address);
  return {
    courseId: config.course.courseId,
    cohort,
    commitment,
    chainNow: commitment.cutoffAt - 1,
    submissions: [{
      id: "attempt-1",
      commitmentAddress: commitment.address,
      attempt: 1,
      receivedAt: new Date(commitment.lockedAt * 1000),
      rubricVersion: cohort.rubricVersion,
      quizScore: 1,
      quizTotal: 3,
      quizPassingScore: 2,
      quizPassed: false,
      artifactUrl: null,
      retakeUnlockedAt: null,
    }],
    decisions: [],
    milestones: [],
    gradingConfig: SOLANA_FOUNDATIONS_GRADING_CONFIG,
  };
}

test("retake is available before cutoff and provisional fail during the review window", () => {
  const input = reviewInput();
  const { cutoffAt, reviewDueAt } = input.commitment;
  assert.deepEqual(getAdminReviewEligibility(input).actions, ["UNLOCK_RETAKE"]);
  assert.deepEqual(getAdminReviewEligibility({ ...input, chainNow: cutoffAt }).actions, ["PROVISIONAL_FAIL"]);
  assert.deepEqual(
    getAdminReviewEligibility({ ...input, chainNow: reviewDueAt - 1 }).actions,
    ["PROVISIONAL_FAIL"],
  );
  assert.deepEqual(getAdminReviewEligibility({ ...input, chainNow: reviewDueAt }).actions, []);
  assert.deepEqual(
    getAdminReviewEligibility({
      ...input,
      chainNow: cutoffAt,
      commitment: { ...input.commitment, state: "PROVISIONAL_FAIL" },
    }).actions,
    [],
  );
});

test("retake is unavailable after an unlock or a second attempt", () => {
  const input = reviewInput();
  const original = input.submissions[0];
  assert.deepEqual(
    getAdminReviewEligibility({
      ...input,
      submissions: [{ ...original, retakeUnlockedAt: new Date() }],
    }).actions,
    [],
  );
  assert.deepEqual(
    getAdminReviewEligibility({
      ...input,
      submissions: [original, { ...original, id: "attempt-2", attempt: 2 }],
    }).actions,
    [],
  );
});

test("provisional fail never overrides a passing quiz routed to the auto-pass verifier", () => {
  const input = reviewInput();
  const submission = { ...input.submissions[0], quizScore: 3, quizPassed: true };
  const eligibility = getAdminReviewEligibility({
    ...input,
    chainNow: input.commitment.cutoffAt,
    gradingConfig: {
      ...SOLANA_FOUNDATIONS_GRADING_CONFIG,
      requiresArtifact: false,
      milestones: [{ key: "quiz", kind: "QUIZ", required: true }],
    },
    submissions: [submission],
    milestones: [{
      milestoneKey: "quiz",
      milestoneKind: "QUIZ",
      status: "PASSED",
      score: 3,
      maxScore: 3,
      passingScore: 2,
      latestSubmissionId: submission.id,
      courseId: input.courseId,
    }],
  });
  assert.equal(eligibility.route.route, "AUTO_PASS");
  assert.deepEqual(eligibility.actions, []);
});

test("review requests reject invalid actions, reason lengths and extra fields", () => {
  assert.deepEqual(
    parseAdminReviewAction({ action: "UNLOCK_RETAKE", reason: " Missed the score " }),
    { action: "UNLOCK_RETAKE", reason: "Missed the score" },
  );
  assert.equal(parseAdminReviewAction({ action: "PASS", reason: "Approved" }), null);
  assert.equal(parseAdminReviewAction({ action: "PROVISIONAL_FAIL", reason: " " }), null);
  assert.equal(parseAdminReviewAction({ action: "PROVISIONAL_FAIL", reason: "x".repeat(501) }), null);
  assert.equal(parseAdminReviewAction({ action: "PROVISIONAL_FAIL", reason: "x", wallet: "ignored" }), null);
});

function fakeRpc() {
  const state = {
    status: null as SignatureStatus | null,
    blockHeight: 10,
    failFirstBroadcast: false,
    observations: [] as string[],
    broadcasts: [] as Buffer[],
  };
  const rpc = {
    async getSignatureStatuses(signatures, options) {
      assert.equal(options?.searchTransactionHistory, true);
      state.observations.push(...signatures);
      return { context: { slot: 1 }, value: [state.status] };
    },
    async getBlockHeight(commitment) {
      assert.equal(commitment, "finalized");
      return state.blockHeight;
    },
    async sendRawTransaction(transaction, options) {
      assert.equal(options?.maxRetries, 0);
      state.broadcasts.push(Buffer.from(transaction));
      if (state.failFirstBroadcast && state.broadcasts.length === 1) throw new Error("RPC timeout");
      return "expected-signature";
    },
  } satisfies Pick<Connection, "getSignatureStatuses" | "getBlockHeight" | "sendRawTransaction">;
  return { rpc, state };
}

test("uncertain broadcast retries the same signed transaction and confirms only its signature", async () => {
  const { rpc, state } = fakeRpc();
  const transaction = Buffer.from("signed transaction");
  const signature = "expected-signature";
  state.failFirstBroadcast = true;
  await assert.rejects(observeAdminReviewTransaction(rpc, signature, transaction, 100), /RPC timeout/);
  assert.equal(await observeAdminReviewTransaction(rpc, signature, transaction, 100), "QUEUED");
  state.status = { slot: 1, confirmations: 2, err: null, confirmationStatus: "confirmed" };
  assert.equal(await observeAdminReviewTransaction(rpc, signature, transaction, 100), "CONFIRMED");
  assert.deepEqual(state.observations, [signature, signature, signature]);
  assert.deepEqual(state.broadcasts, [transaction, transaction]);
});

test("a rejected or expired signature fails without sending a replacement", async () => {
  const { rpc, state } = fakeRpc();
  const transaction = Buffer.from("signed transaction");
  const signature = "expected-signature";
  state.status = { slot: 1, confirmations: 2, err: "BlockhashNotFound", confirmationStatus: "confirmed" };
  assert.equal(await observeAdminReviewTransaction(rpc, signature, transaction, 100), "FAILED");
  state.status = null;
  state.blockHeight = 101;
  assert.equal(await observeAdminReviewTransaction(rpc, signature, transaction, 100), "FAILED");
  assert.deepEqual(state.observations, [signature, signature, signature]);
  assert.deepEqual(state.broadcasts, []);
});

test("the review routes authenticate callers before they read queue parameters or input", async () => {
  const fakeValues = {
    LOCKIN_DATABASE_URL: "postgres://unused:unused@localhost:1/unused",
    LOCKIN_SESSION_SECRET: "admin-review-test-only",
    LOCKIN_PROTOCOL_ORIGIN: "https://protocol.example.test",
  };
  const previous = new Map(Object.keys(fakeValues).map((name) => [name, process.env[name]]));
  Object.assign(process.env, fakeValues);
  try {
    const base = "https://protocol.example.test/v1/admin/learn/reviews";
    assert.equal((await GET(new NextRequest(`${base}?cursor=invalid`))).status, 401);
    const request = new NextRequest(`${base}/invalid/actions`, { method: "POST", body: "not json" });
    assert.equal((await POST(request, { params: Promise.resolve({ wallet: "invalid" }) })).status, 401);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("artifact PASS requires an eligible submission and its exact receipt ID", () => {
  const input = reviewInput();
  const artifact = {
    ...input.submissions[0],
    quizScore: 3,
    quizPassed: true,
    artifactUrl: "https://example.test/work",
  };
  assert.deepEqual(getAdminReviewEligibility({ ...input, submissions: [artifact] }).actions, ["PASS"]);
  assert.equal(parseAdminReviewAction({ action: "PASS", reason: "Artifact accepted" }), null);
  const submissionId = "6c0011db-acce-4128-8bd7-563bed0fd52d";
  assert.deepEqual(parseAdminReviewAction({ action: "PASS", reason: "Artifact accepted", submissionId }),
    { action: "PASS", reason: "Artifact accepted", submissionId });
});
