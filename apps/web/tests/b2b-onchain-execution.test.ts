import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  type B2bAttestationPayload,
  type B2bExecutionErrorCode,
  createDeterministicEd25519Keypair,
  signB2bAttestation,
} from "../lib/b2b/attestation";
import { createLockInB2bClient } from "../lib/b2b/sdk";
import {
  type B2bIssuerRecord,
  type B2bVerifierDeps,
  MemoryB2bAttestationStore,
  MemoryB2bIssuerRegistry,
  respondToB2bAttestation,
  respondToB2bAttestationStatus,
  verifyInternalB2bApiKey,
} from "../lib/server/b2b-verifier";
import {
  type B2bChainDecisionSender,
  type B2bWorkerStore,
  DEFAULT_B2B_LEASE_SECONDS,
  type PendingB2bDecisionRow,
  processPendingB2bDecision,
} from "../lib/server/b2b-worker";
import { classifyCommitmentReviewRoute } from "../lib/server/review-routing";
import type {
  ChainClient,
  OnChainCohortState,
  OnChainCommitment,
} from "../lib/server/solana";

const ISSUER_KEY = createDeterministicEd25519Keypair("lock-in:b2b-onchain:test-issuer:v1");
const VERIFIER_WALLET = "5E6F7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B";
const COHORT_ADDRESS = "ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1";
const COHORT_ID = "d36650cf-1497-4f5a-8b15-2fc7d28db6e4";
const COURSE_ID = "9e3e183e-c378-47c5-a189-24a546c2ebd1";
const LEARNER_WALLET = "AG9ZypHFV3vz2dJXomiDvyNDFkCyXHp83yFodCqFJDWM";
const COMMITMENT_ADDRESS = "7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D";
const INTERNAL_KEY = "test-internal-b2b-secret-key-2026";

function makeCohort(overrides: Partial<OnChainCohortState> = {}): OnChainCohortState {
  return {
    programId: "Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM",
    cohortAddress: COHORT_ADDRESS,
    cohortId: COHORT_ID,
    operator: VERIFIER_WALLET,
    testMint: "2qs6HjDex23LnHNu3p6nzEwLiRffGKteaLvUedyGtFDC",
    tokenProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    principal: BigInt(20_000_000),
    slashBps: 5000,
    slashDestination: "CifFUbVaRkRpuQehDX2j7CdDEenG3pTgzEkkDDh5ChuA",
    enrollmentOpensAt: Math.floor(Date.parse("2027-01-01T00:00:00Z") / 1000),
    enrollmentClosesAt: Math.floor(Date.parse("2027-01-02T00:00:00Z") / 1000),
    courseDeadlineAt: Math.floor(Date.parse("2027-01-15T00:00:00Z") / 1000),
    reviewSeconds: 172_800,
    appealSeconds: 259_200,
    appealReviewSeconds: 259_200,
    enrollmentCap: 50,
    rubricVersion: "solana-foundations-v1",
    verifier: VERIFIER_WALLET,
    appealReviewer: "9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D2E3F",
    enrolledCount: 1,
    enrollmentPaused: false,
    policyVersion: "v2",
    ...overrides,
  };
}

function makeCommitment(overrides: Partial<OnChainCommitment> = {}): OnChainCommitment {
  return {
    address: COMMITMENT_ADDRESS,
    policyAddress: COHORT_ADDRESS,
    learner: LEARNER_WALLET,
    principal: BigInt(20_000_000),
    state: "ACTIVE",
    outcome: null,
    funds: null,
    lockedAt: Math.floor(Date.parse("2027-01-01T10:00:00Z") / 1000),
    cutoffAt: Math.floor(Date.parse("2027-01-15T00:00:00Z") / 1000),
    reviewDueAt: Math.floor(Date.parse("2027-01-17T00:00:00Z") / 1000),
    finalizedAt: null,
    settledAt: null,
    withdrawnAt: null,
    appealClosesAt: null,
    appealReviewDueAt: null,
    ...overrides,
  };
}

class InMemoryB2bWorkerStore implements B2bWorkerStore {
  readonly leases = new Map<string, { claimToken: string; claimedUntilMs: number }>();
  readonly sendAttempted = new Set<string>();
  readonly confirmed: Array<{
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    txSignature: string | null;
    confirmedAt: Date;
  }> = [];
  readonly failed: Array<{
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    errorCode: B2bExecutionErrorCode;
    errorMessage: string;
  }> = [];
  readonly retryBackoffs: Array<{
    reviewDecisionId: string;
    attempts: number;
  }> = [];
  nowMs = Date.parse("2027-01-14T12:10:00Z");

  constructor(private readonly pendingRows: PendingB2bDecisionRow[]) {}

  async listPendingDecisions(): Promise<PendingB2bDecisionRow[]> {
    return this.pendingRows;
  }

  async claimPendingDecision(
    reviewDecisionId: string,
    leaseSeconds: number = DEFAULT_B2B_LEASE_SECONDS,
  ): Promise<{ claimToken: string } | null> {
    const existing = this.leases.get(reviewDecisionId);
    if (existing && existing.claimedUntilMs > this.nowMs) {
      return null;
    }
    const claimToken = randomUUID();
    this.leases.set(reviewDecisionId, {
      claimToken,
      claimedUntilMs: this.nowMs + leaseSeconds * 1000,
    });
    return { claimToken };
  }

  async markSendAttempted(params: {
    reviewDecisionId: string;
    claimToken: string;
    attemptedAt: Date;
  }): Promise<void> {
    const lease = this.leases.get(params.reviewDecisionId);
    if (lease && lease.claimToken === params.claimToken) {
      this.sendAttempted.add(params.reviewDecisionId);
    }
  }

  async markConfirmed(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    txSignature: string | null;
    confirmedAt: Date;
    attempts: number;
  }): Promise<boolean> {
    this.leases.delete(params.reviewDecisionId);
    this.confirmed.push({
      issuerId: params.issuerId,
      decisionId: params.decisionId,
      reviewDecisionId: params.reviewDecisionId,
      txSignature: params.txSignature,
      confirmedAt: params.confirmedAt,
    });
    return true;
  }

  async markFailed(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    errorCode: B2bExecutionErrorCode;
    errorMessage: string;
    attempts: number;
    claimToken?: string;
  }): Promise<boolean> {
    if (params.claimToken) {
      const lease = this.leases.get(params.reviewDecisionId);
      if (!lease || lease.claimToken !== params.claimToken) {
        return false;
      }
    }
    this.leases.delete(params.reviewDecisionId);
    this.failed.push({
      issuerId: params.issuerId,
      decisionId: params.decisionId,
      reviewDecisionId: params.reviewDecisionId,
      errorCode: params.errorCode,
      errorMessage: params.errorMessage,
    });
    return true;
  }

  async recordRetryBackoff(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    errorMessage: string;
    attempts: number;
    claimToken?: string;
  }): Promise<void> {
    this.leases.delete(params.reviewDecisionId);
    this.retryBackoffs.push({
      reviewDecisionId: params.reviewDecisionId,
      attempts: params.attempts,
    });
    const row = this.pendingRows.find((r) => r.reviewDecisionId === params.reviewDecisionId);
    if (row) {
      row.attemptCount += params.attempts;
      row.lastAttemptAt = new Date(this.nowMs);
    }
  }
}

function makePendingRow(
  overrides: Partial<PendingB2bDecisionRow> = {},
): PendingB2bDecisionRow {
  return {
    issuerId: "partner-solana-guild-devnet",
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01",
    reviewDecisionId: "b8c4e5f1-2345-4678-9abc-def012345678",
    commitmentAddress: COMMITMENT_ADDRESS,
    cohortAddress: COHORT_ADDRESS,
    cohortId: COHORT_ID,
    courseId: COURSE_ID,
    learnerWallet: LEARNER_WALLET,
    policyVersion: "v2",
    outcome: "PASS",
    action: "RECORD_PASS",
    reason: "Passed partner milestone review.",
    evaluatedAtSec: Math.floor(Date.parse("2027-01-14T12:00:00Z") / 1000),
    createdAt: new Date("2027-01-14T12:10:00Z"),
    updatedAt: new Date("2027-01-14T12:10:00Z"),
    sendAttemptedAt: null,
    attemptCount: 0,
    lastAttemptAt: null,
    ...overrides,
  };
}

function makeChainClient(params: {
  cohort?: OnChainCohortState | null;
  commitment?: OnChainCommitment | null | (() => OnChainCommitment | null);
  chainNowSec: number;
}): ChainClient {
  return {
    async getCohort() {
      return params.cohort === undefined ? makeCohort() : params.cohort;
    },
    async getPermitAndCommitment() {
      const commitment =
        typeof params.commitment === "function"
          ? params.commitment()
          : params.commitment === undefined
            ? makeCommitment()
            : params.commitment;
      return { hasPermit: true, commitment };
    },
    async getChainUnixTime() {
      return params.chainNowSec;
    },
  };
}

test("B2B internal API key check enforces 503 when unconfigured and constant-time 401 on missing/wrong key", () => {
  const unconfigured = verifyInternalB2bApiKey(new Headers(), "");
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) {
    assert.equal(unconfigured.status, 503);
    assert.equal(unconfigured.code, "TEMPORARILY_UNAVAILABLE");
  }

  const missing = verifyInternalB2bApiKey(new Headers(), INTERNAL_KEY);
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.status, 401);
    assert.equal(missing.code, "UNAUTHENTICATED");
  }

  const wrong = verifyInternalB2bApiKey(
    new Headers({ "x-lockin-internal-key": "wrong-key" }),
    INTERNAL_KEY,
  );
  assert.equal(wrong.ok, false);
  if (!wrong.ok) {
    assert.equal(wrong.status, 401);
    assert.equal(wrong.code, "UNAUTHENTICATED");
  }

  const valid = verifyInternalB2bApiKey(
    new Headers({ "x-lockin-internal-key": INTERNAL_KEY }),
    INTERNAL_KEY,
  );
  assert.equal(valid.ok, true);
});

test("B2B POST intake + GET status enforce key auth, return PENDING/CONFIRMED/FAILED/404, and reject FAILED replay with 409", async () => {
  const store = new MemoryB2bAttestationStore();
  const issuer: B2bIssuerRecord = {
    issuerId: "partner-solana-guild-devnet",
    label: "Simulated Partner",
    publicKey: ISSUER_KEY.publicKeyBase58,
    status: "ACTIVE",
    revokedAt: null,
    allowedClusters: ["devnet"],
    allowedCohortAddresses: [COHORT_ADDRESS],
    allowedCourseIds: [COURSE_ID],
    allowedPolicyVersions: ["v2"],
  };

  const deps: B2bVerifierDeps = {
    cluster: "devnet",
    issuerRegistry: new MemoryB2bIssuerRegistry([issuer]),
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    }),
    store,
    executor: {
      verifierWallet: "",
      async executeDecision() {
        return { txStatus: "PENDING", txSignature: null };
      },
    },
    resolveApprovedCourseIdForCohort(cohortAddress) {
      return cohortAddress === COHORT_ADDRESS ? COURSE_ID : null;
    },
    now: () => new Date("2027-01-14T12:10:00Z"),
  };

  const payload: B2bAttestationPayload = {
    version: "1",
    domain: "lock-in.b2b.attestation.v1",
    cluster: "devnet",
    issuerId: issuer.issuerId,
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01",
    commitmentAddress: COMMITMENT_ADDRESS,
    learnerWallet: LEARNER_WALLET,
    cohortAddress: COHORT_ADDRESS,
    cohortId: COHORT_ID,
    courseId: COURSE_ID,
    policyVersion: "v2",
    rubricVersion: "solana-foundations-v1",
    outcome: "PASS",
    reason: "Passed partner milestone review.",
    evaluatedAt: "2027-01-14T12:00:00Z",
    issuedAt: "2027-01-14T12:05:00Z",
    expiresAt: "2027-01-14T18:05:00Z",
  };
  const { signature } = signB2bAttestation(payload, ISSUER_KEY.privateKey);

  // Missing key -> 401
  const unauthPost = await respondToB2bAttestation(
    new NextRequest("http://127.0.0.1:3000/v1/internal/b2b/attestations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attestation: payload, signature }),
    }),
    deps,
    { internalApiKey: INTERNAL_KEY },
  );
  assert.equal(unauthPost.status, 401);

  // Valid key -> 201 PENDING and review_decisions uses cohort.verifier
  const acceptedPost = await respondToB2bAttestation(
    new NextRequest("http://127.0.0.1:3000/v1/internal/b2b/attestations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-lockin-internal-key": INTERNAL_KEY,
      },
      body: JSON.stringify({ attestation: payload, signature }),
    }),
    deps,
    { internalApiKey: INTERNAL_KEY },
  );
  assert.equal(acceptedPost.status, 201);
  assert.equal(store.reviewDecisions[0]?.reviewerWallet, VERIFIER_WALLET);

  // GET status while PENDING: raw reason without [b2b:] prefix, confirmedAt null, errorCode null
  const pendingStatusRes = await respondToB2bAttestationStatus(
    new NextRequest(
      `http://127.0.0.1:3000/v1/internal/b2b/attestations/${payload.issuerId}/${payload.decisionId}`,
      { headers: { "x-lockin-internal-key": INTERNAL_KEY } },
    ),
    { issuerId: payload.issuerId, decisionId: payload.decisionId },
    store,
    { internalApiKey: INTERNAL_KEY },
  );
  assert.equal(pendingStatusRes.status, 200);
  const pendingBody = (await pendingStatusRes.json()) as Record<string, unknown>;
  assert.equal(pendingBody.txStatus, "PENDING");
  assert.equal(pendingBody.reason, "Passed partner milestone review.");
  assert.equal(pendingBody.confirmedAt, null);
  assert.equal(pendingBody.errorCode, null);

  // Mark FAILED -> GET returns FAILED with enum errorCode, and POST replay returns 409 (NOT 200)
  store.setExecutionStatus({
    issuerId: payload.issuerId,
    decisionId: payload.decisionId,
    txStatus: "FAILED",
    txSignature: null,
    confirmedAt: null,
    updatedAt: "2027-01-17T00:05:00Z",
    errorCode: "REVIEW_WINDOW_EXPIRED",
    errorMessage:
      "Commitment review window expired before the verifier decision could be executed.",
  });

  const failedStatusRes = await respondToB2bAttestationStatus(
    new NextRequest(
      `http://127.0.0.1:3000/v1/internal/b2b/attestations/${payload.issuerId}/${payload.decisionId}`,
      { headers: { "x-lockin-internal-key": INTERNAL_KEY } },
    ),
    { issuerId: payload.issuerId, decisionId: payload.decisionId },
    store,
    { internalApiKey: INTERNAL_KEY },
  );
  assert.equal(failedStatusRes.status, 200);
  const failedBody = (await failedStatusRes.json()) as Record<string, unknown>;
  assert.equal(failedBody.txStatus, "FAILED");
  assert.equal(failedBody.confirmedAt, null);
  assert.equal(failedBody.errorCode, "REVIEW_WINDOW_EXPIRED");

  // Re-submitting the failed attestation via SDK must return ok: false (409 ATTESTATION_EXECUTION_FAILED)
  const sdkClient = createLockInB2bClient({
    baseUrl: "http://127.0.0.1:3000",
    issuerId: issuer.issuerId,
    privateKey: ISSUER_KEY.privateKey,
    internalApiKey: INTERNAL_KEY,
    retryDelayMs: 0,
    fetchImpl: async (url, init) =>
      respondToB2bAttestation(
        new NextRequest(String(url), {
          method: init?.method ?? "POST",
          headers: init?.headers as HeadersInit | undefined,
          body: typeof init?.body === "string" ? init.body : undefined,
        }),
        deps,
        { internalApiKey: INTERNAL_KEY },
      ),
  });
  const replayFailedRes = await sdkClient.submitSigned({ attestation: payload, signature });
  assert.equal(replayFailedRes.ok, false);
  if (!replayFailedRes.ok) {
    assert.equal(replayFailedRes.status, 409);
    assert.equal(replayFailedRes.code, "ATTESTATION_EXECUTION_FAILED");
    assert.equal(replayFailedRes.retryable, false);
  }

  // Unknown decisionId -> 404 ATTESTATION_NOT_FOUND
  const notFoundRes = await respondToB2bAttestationStatus(
    new NextRequest(
      `http://127.0.0.1:3000/v1/internal/b2b/attestations/${payload.issuerId}/00000000-0000-4000-8000-000000000000`,
      { headers: { "x-lockin-internal-key": INTERNAL_KEY } },
    ),
    {
      issuerId: payload.issuerId,
      decisionId: "00000000-0000-4000-8000-000000000000",
    },
    store,
    { internalApiKey: INTERNAL_KEY },
  );
  assert.equal(notFoundRes.status, 404);
});

test("B2B worker reconciles landed tx when retry gets deterministic rejection (review #1)", async () => {
  const row = makePendingRow();
  const store = new InMemoryB2bWorkerStore([row]);
  let chainState = makeCommitment({ state: "ACTIVE", outcome: null });
  let sendAttempts = 0;

  const res = await processPendingB2bDecision({
    row,
    chainClient: makeChainClient({
      commitment: () => chainState,
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    }),
    store,
    verifierWallet: VERIFIER_WALLET,
    sender: {
      async sendRecordPass() {
        sendAttempts += 1;
        if (sendAttempts === 1) {
          // First attempt actually landed on chain before timing out on RPC.
          chainState = makeCommitment({
            state: "FINAL",
            outcome: "PASS",
            finalizedAt: Math.floor(Date.parse("2027-01-14T12:10:02Z") / 1000),
          });
          throw new Error("fetch failed: RPC confirmation timeout");
        }
        // Retry is rejected by Anchor because the commitment is already FINAL/PASS.
        throw new Error("AnchorError caused by account: commitment. Error Code: InvalidState.");
      },
      async sendRecordProvisionalFail() {
        throw new Error("unused");
      },
    },
    retryOptions: { maxAttempts: 3, baseDelayMs: 0, sleep: async () => undefined },
  });

  assert.equal(sendAttempts, 2);
  assert.equal(res.outcome, "RECONCILED_CONFIRMED");
  assert.equal(store.confirmed.length, 1);
  assert.equal(store.failed.length, 0);
});

test("B2B worker dedicated lease blocks concurrent worker mid-send immediately after intake (review #2)", async () => {
  const row = makePendingRow();
  const store = new InMemoryB2bWorkerStore([row]);
  assert.equal(DEFAULT_B2B_LEASE_SECONDS >= 180, true);

  let releaseSend!: () => void;
  const sendStarted = new Promise<void>((resolve) => {
    releaseSend = resolve;
  });
  let finishSend!: () => void;
  const sendGate = new Promise<void>((resolve) => {
    finishSend = resolve;
  });
  let sendCount = 0;

  const sender: B2bChainDecisionSender = {
    async sendRecordPass() {
      sendCount += 1;
      releaseSend();
      await sendGate;
      return "passSig11111111111111111111111111111111111111111111111111111111111111";
    },
    async sendRecordProvisionalFail() {
      throw new Error("unused");
    },
  };

  const chainClient = makeChainClient({
    chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
  });

  // Worker A starts immediately at intake time (t = 0ms).
  const workerAPromise = processPendingB2bDecision({
    row,
    chainClient,
    store,
    verifierWallet: VERIFIER_WALLET,
    sender,
    retryOptions: { baseDelayMs: 0, sleep: async () => undefined },
  });

  await sendStarted;

  // Worker B arrives 200ms later (well within 1s of createdAt!) and must be blocked by lease.
  store.nowMs += 200;
  const workerBResult = await processPendingB2bDecision({
    row,
    chainClient,
    store,
    verifierWallet: VERIFIER_WALLET,
    sender,
    retryOptions: { baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(workerBResult.outcome, "LOCKED_BY_OTHER_WORKER");
  assert.equal(sendCount, 1);

  finishSend();
  const workerAResult = await workerAPromise;
  assert.equal(workerAResult.outcome, "CONFIRMED");
  assert.equal(sendCount, 1);
});

test("B2B worker keeps verifier mismatch PENDING, isolates retry budgets per decision, and only reconciles own sends (review #4, #5, #6)", async () => {
  // #4: Verifier mismatch leaves PENDING (does not permanently mark FAILED).
  const rowA = makePendingRow();
  const mismatchStore = new InMemoryB2bWorkerStore([rowA]);
  const mismatchRes = await processPendingB2bDecision({
    row: rowA,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    }),
    store: mismatchStore,
    verifierWallet: "9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D2E3F",
    sender: {
      async sendRecordPass() {
        throw new Error("should not be called");
      },
      async sendRecordProvisionalFail() {
        throw new Error("should not be called");
      },
    },
  });
  assert.equal(mismatchRes.outcome, "VERIFIER_MISMATCH_SKIPPED");
  assert.equal(mismatchStore.failed.length, 0);

  // #5: Per-decision retry budget: Decision A hits RETRY_EXHAUSTED, Decision B on same commitment starts fresh.
  const decisionA = makePendingRow({
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c10",
    reviewDecisionId: "b8c4e5f1-2345-4678-9abc-def012345610",
  });
  const decisionB = makePendingRow({
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c11",
    reviewDecisionId: "b8c4e5f1-2345-4678-9abc-def012345611",
  });
  const retryStore = new InMemoryB2bWorkerStore([decisionA, decisionB]);
  const flakySender: B2bChainDecisionSender = {
    async sendRecordPass() {
      throw new Error("fetch failed: ECONNRESET");
    },
    async sendRecordProvisionalFail() {
      throw new Error("unused");
    },
  };
  const chainClient = makeChainClient({
    chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
  });

  const resA = await processPendingB2bDecision({
    row: decisionA,
    chainClient,
    store: retryStore,
    verifierWallet: VERIFIER_WALLET,
    sender: flakySender,
    maxTotalAttempts: 2,
    retryOptions: { maxAttempts: 2, baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(resA.outcome, "FAILED");
  if (resA.outcome === "FAILED") {
    assert.equal(resA.errorCode, "RETRY_EXHAUSTED");
  }

  // Decision B on the SAME commitment has its own fresh attemptCount=0, so 1 transient error schedules retry (not exhausted!).
  const resB = await processPendingB2bDecision({
    row: decisionB,
    chainClient,
    store: retryStore,
    verifierWallet: VERIFIER_WALLET,
    sender: flakySender,
    maxTotalAttempts: 3,
    retryOptions: { maxAttempts: 1, baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(resB.outcome, "RETRY_SCHEDULED");
  assert.equal(decisionB.attemptCount, 1);

  // #6: Row that was NEVER sent by this worker (sendAttemptedAt === null) must NOT credit an operator's PROVISIONAL_FAIL.
  const unsentFailRow = makePendingRow({
    outcome: "PROVISIONAL_FAIL",
    action: "RECORD_PROVISIONAL_FAIL",
    sendAttemptedAt: null,
  });
  const unsentStore = new InMemoryB2bWorkerStore([unsentFailRow]);
  const unsentRes = await processPendingB2bDecision({
    row: unsentFailRow,
    chainClient: makeChainClient({
      commitment: makeCommitment({ state: "PROVISIONAL_FAIL" }),
      chainNowSec: Math.floor(Date.parse("2027-01-15T01:00:00Z") / 1000),
    }),
    store: unsentStore,
    verifierWallet: VERIFIER_WALLET,
    sender: flakySender,
  });
  assert.equal(unsentRes.outcome, "FAILED");
  if (unsentRes.outcome === "FAILED") {
    assert.equal(unsentRes.errorCode, "COMMITMENT_NOT_ACTIVE");
  }
  assert.equal(unsentStore.confirmed.length, 0);

  // Conversely, a row that WAS sent by this worker (sendAttemptedAt !== null) reconciles cleanly after crash.
  const sentPassRow = makePendingRow({
    sendAttemptedAt: new Date("2027-01-14T12:11:00Z"),
  });
  const sentStore = new InMemoryB2bWorkerStore([sentPassRow]);
  const sentRes = await processPendingB2bDecision({
    row: sentPassRow,
    chainClient: makeChainClient({
      commitment: makeCommitment({
        state: "FINAL",
        outcome: "PASS",
        finalizedAt: Math.floor(Date.parse("2027-01-14T12:12:00Z") / 1000),
      }),
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:15:00Z") / 1000),
    }),
    store: sentStore,
    verifierWallet: VERIFIER_WALLET,
    sender: flakySender,
  });
  assert.equal(sentRes.outcome, "RECONCILED_CONFIRMED");
  assert.equal(sentStore.confirmed.length, 1);
});

test("B2B worker holds pre-cutoff PROVISIONAL_FAIL, executes after cutoff, and expires past reviewDueAt", async () => {
  let failSent = 0;
  const sender: B2bChainDecisionSender = {
    async sendRecordPass() {
      throw new Error("unused");
    },
    async sendRecordProvisionalFail() {
      failSent += 1;
      return "failSig22222222222222222222222222222222222222222222222222222222222222";
    },
  };

  const failRow = makePendingRow({
    outcome: "PROVISIONAL_FAIL",
    action: "RECORD_PROVISIONAL_FAIL",
  });
  const failStore = new InMemoryB2bWorkerStore([failRow]);

  const preCutoffRes = await processPendingB2bDecision({
    row: failRow,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-14T23:59:00Z") / 1000),
    }),
    store: failStore,
    verifierWallet: VERIFIER_WALLET,
    sender,
    retryOptions: { baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(preCutoffRes.outcome, "WAITING_FOR_CUTOFF");
  assert.equal(failSent, 0);

  const postCutoffRes = await processPendingB2bDecision({
    row: failRow,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-15T00:01:00Z") / 1000),
    }),
    store: failStore,
    verifierWallet: VERIFIER_WALLET,
    sender,
    retryOptions: { baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(postCutoffRes.outcome, "CONFIRMED");
  assert.equal(failSent, 1);

  const expiredStore = new InMemoryB2bWorkerStore([failRow]);
  const expiredRes = await processPendingB2bDecision({
    row: failRow,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-17T00:05:00Z") / 1000),
    }),
    store: expiredStore,
    verifierWallet: VERIFIER_WALLET,
    sender,
    retryOptions: { baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(expiredRes.outcome, "FAILED");
  if (expiredRes.outcome === "FAILED") {
    assert.equal(expiredRes.errorCode, "REVIEW_WINDOW_EXPIRED");
  }
});

test("Auto-pass classifier never takes over or overwrites stale PENDING or CONFIRMED B2B decisions", () => {
  const cohort = makeCohort();
  const commitment = makeCommitment();
  const staleB2bPass = {
    id: "b8c4e5f1-2345-4678-9abc-def012345678",
    commitmentAddress: COMMITMENT_ADDRESS,
    submissionId: null,
    action: "RECORD_PASS" as const,
    outcome: "PASS" as const,
    txStatus: "PENDING" as const,
    txSignature: null,
    reason: "[b2b:partner-solana-guild-devnet] Verified milestone.",
    updatedAt: new Date("2027-01-14T10:00:00Z"),
    isB2b: true,
  };

  const passRoute = classifyCommitmentReviewRoute({
    courseId: COURSE_ID,
    cohort,
    commitment,
    chainNow: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    now: new Date("2027-01-14T12:10:00Z"),
    submissions: [
      {
        id: "sub-1",
        commitmentAddress: COMMITMENT_ADDRESS,
        attempt: 1,
        receivedAt: new Date("2027-01-14T09:00:00Z"),
        rubricVersion: "solana-foundations-v1",
        quizScore: 3,
        quizTotal: 3,
        quizPassingScore: 3,
        quizPassed: true,
        artifactUrl: null,
        retakeUnlockedAt: null,
      },
    ],
    milestones: [
      {
        milestoneKey: "quiz_core",
        milestoneKind: "QUIZ",
        status: "PASSED",
        score: 3,
        maxScore: 3,
        passingScore: 3,
        latestSubmissionId: "sub-1",
        courseId: COURSE_ID,
      },
    ],
    decisions: [staleB2bPass],
  });
  assert.equal(passRoute.route, "NO_ACTION");
  if (passRoute.route === "NO_ACTION") {
    assert.equal(passRoute.reason, "Waiting for B2B decision execution.");
  }
});
