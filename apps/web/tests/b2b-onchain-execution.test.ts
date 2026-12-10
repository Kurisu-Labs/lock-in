import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  type B2bAttestationPayload,
  type B2bExecutionErrorCode,
  createDeterministicEd25519Keypair,
  signB2bAttestation,
} from "../lib/b2b/attestation";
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
  type PendingB2bDecisionRow,
  processPendingB2bDecision,
} from "../lib/server/b2b-worker";
import type { ExistingSettlementJob } from "../lib/server/ops-core";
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
  readonly jobs = new Map<string, ExistingSettlementJob>();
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
  allowClaim = true;

  constructor(private readonly pendingRows: PendingB2bDecisionRow[]) {}

  async listPendingDecisions(): Promise<PendingB2bDecisionRow[]> {
    return this.pendingRows;
  }

  async getJob(commitmentAddress: string): Promise<ExistingSettlementJob | null> {
    return this.jobs.get(commitmentAddress) ?? null;
  }

  async claimPendingDecision(): Promise<{ claimToken: string } | null> {
    if (!this.allowClaim) return null;
    return { claimToken: "2027-01-14T12:10:05.000Z" };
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
    this.confirmed.push({
      issuerId: params.issuerId,
      decisionId: params.decisionId,
      reviewDecisionId: params.reviewDecisionId,
      txSignature: params.txSignature,
      confirmedAt: params.confirmedAt,
    });
    this.jobs.set(params.commitmentAddress, {
      status: "CONFIRMED",
      attempts: (this.jobs.get(params.commitmentAddress)?.attempts ?? 0) + params.attempts,
      updatedAt: params.confirmedAt,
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
  }): Promise<boolean> {
    this.failed.push({
      issuerId: params.issuerId,
      decisionId: params.decisionId,
      reviewDecisionId: params.reviewDecisionId,
      errorCode: params.errorCode,
      errorMessage: params.errorMessage,
    });
    this.jobs.set(params.commitmentAddress, {
      status: "FAILED",
      attempts: (this.jobs.get(params.commitmentAddress)?.attempts ?? 0) + params.attempts,
      updatedAt: new Date(),
    });
    return true;
  }

  async recordRetryBackoff(params: {
    commitmentAddress: string;
    errorMessage: string;
    attempts: number;
  }): Promise<void> {
    this.jobs.set(params.commitmentAddress, {
      status: "FAILED",
      attempts: (this.jobs.get(params.commitmentAddress)?.attempts ?? 0) + params.attempts,
      updatedAt: new Date(),
    });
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
    ...overrides,
  };
}

function makeChainClient(params: {
  cohort?: OnChainCohortState | null;
  commitment?: OnChainCommitment | null;
  chainNowSec: number;
}): ChainClient {
  return {
    async getCohort() {
      return params.cohort === undefined ? makeCohort() : params.cohort;
    },
    async getPermitAndCommitment() {
      return {
        hasPermit: true,
        commitment: params.commitment === undefined ? makeCommitment() : params.commitment,
      };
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

test("B2B POST intake + GET status endpoint enforce key auth and return PENDING, CONFIRMED, FAILED, and 404 shapes", async () => {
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
  const acceptedBody = (await acceptedPost.json()) as { txStatus: string };
  assert.equal(acceptedBody.txStatus, "PENDING");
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
  assert.equal(pendingBody.errorMessage, null);

  // Mark CONFIRMED and verify confirmedAt is populated separately from updatedAt
  store.setExecutionStatus({
    issuerId: payload.issuerId,
    decisionId: payload.decisionId,
    txStatus: "CONFIRMED",
    txSignature: "5MDYvuEstzyFwk4ZT62SQ2yxXpe91DLPaK81opFmcTpS8jL3zbAHj6zXXrtGirXYkgufiHoBRGPYfLpCp6Kq2viZ",
    confirmedAt: "2027-01-14T12:10:15Z",
    updatedAt: "2027-01-14T12:10:15Z",
    errorCode: null,
    errorMessage: null,
  });
  const confirmedStatusRes = await respondToB2bAttestationStatus(
    new NextRequest(
      `http://127.0.0.1:3000/v1/internal/b2b/attestations/${payload.issuerId}/${payload.decisionId}`,
      { headers: { "x-lockin-internal-key": INTERNAL_KEY } },
    ),
    { issuerId: payload.issuerId, decisionId: payload.decisionId },
    store,
    { internalApiKey: INTERNAL_KEY },
  );
  assert.equal(confirmedStatusRes.status, 200);
  const confirmedBody = (await confirmedStatusRes.json()) as Record<string, unknown>;
  assert.equal(confirmedBody.txStatus, "CONFIRMED");
  assert.equal(confirmedBody.confirmedAt, "2027-01-14T12:10:15Z");
  assert.equal(confirmedBody.errorCode, null);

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
  const notFoundBody = (await notFoundRes.json()) as { code: string };
  assert.equal(notFoundBody.code, "ATTESTATION_NOT_FOUND");
});

test("B2B worker executes PASS, holds pre-cutoff PROVISIONAL_FAIL, expires past reviewDueAt, and reconciles crashes", async () => {
  let passSent = 0;
  let failSent = 0;
  let capturedEvaluatedAt = 0;

  const sender: B2bChainDecisionSender = {
    async sendRecordPass({ evaluatedAtSec }) {
      passSent += 1;
      capturedEvaluatedAt = evaluatedAtSec;
      return "passSig11111111111111111111111111111111111111111111111111111111111111";
    },
    async sendRecordProvisionalFail() {
      failSent += 1;
      return "failSig22222222222222222222222222222222222222222222222222222222222222";
    },
  };

  // 1. Valid PASS executes and confirms
  const passRow = makePendingRow();
  const passStore = new InMemoryB2bWorkerStore([passRow]);
  const passRes = await processPendingB2bDecision({
    row: passRow,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    }),
    store: passStore,
    verifierWallet: VERIFIER_WALLET,
    sender,
    retryOptions: { baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(passRes.outcome, "CONFIRMED");
  assert.equal(passSent, 1);
  assert.equal(capturedEvaluatedAt, passRow.evaluatedAtSec);
  assert.equal(passStore.confirmed.length, 1);

  // 2. PROVISIONAL_FAIL before cutoff waits in PENDING without sending tx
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
  assert.equal(failStore.failed.length, 0);

  // 3. Same PROVISIONAL_FAIL after cutoff executes and confirms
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

  // 4. PROVISIONAL_FAIL past reviewDueAt marks FAILED with REVIEW_WINDOW_EXPIRED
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
  assert.equal(failSent, 1);

  // 5. Crash recovery: chain already shows FINAL/PASS -> reconciles without resending
  const crashStore = new InMemoryB2bWorkerStore([passRow]);
  const crashRes = await processPendingB2bDecision({
    row: passRow,
    chainClient: makeChainClient({
      commitment: makeCommitment({
        state: "FINAL",
        outcome: "PASS",
        finalizedAt: Math.floor(Date.parse("2027-01-14T12:12:00Z") / 1000),
      }),
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:15:00Z") / 1000),
    }),
    store: crashStore,
    verifierWallet: VERIFIER_WALLET,
    sender,
    retryOptions: { baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(crashRes.outcome, "RECONCILED_CONFIRMED");
  assert.equal(passSent, 1);
  assert.equal(crashStore.confirmed.length, 1);
});

test("B2B worker enforces VERIFIER_MISMATCH, CHAIN_REJECTED, RETRY_EXHAUSTED, and lease contention", async () => {
  const row = makePendingRow();

  // VERIFIER_MISMATCH
  const mismatchStore = new InMemoryB2bWorkerStore([row]);
  const mismatchRes = await processPendingB2bDecision({
    row,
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
  assert.equal(mismatchRes.outcome, "FAILED");
  if (mismatchRes.outcome === "FAILED") {
    assert.equal(mismatchRes.errorCode, "VERIFIER_MISMATCH");
  }

  // Deterministic Anchor rejection -> CHAIN_REJECTED in 1 attempt, partner-safe message
  let chainCalls = 0;
  const rejectedStore = new InMemoryB2bWorkerStore([row]);
  const rejectedRes = await processPendingB2bDecision({
    row,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    }),
    store: rejectedStore,
    verifierWallet: VERIFIER_WALLET,
    sender: {
      async sendRecordPass() {
        chainCalls += 1;
        throw new Error("AnchorError caused by account: commitment. Error Code: InvalidState.");
      },
      async sendRecordProvisionalFail() {
        throw new Error("unused");
      },
    },
    retryOptions: { maxAttempts: 3, baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(chainCalls, 1);
  assert.equal(rejectedRes.outcome, "FAILED");
  if (rejectedRes.outcome === "FAILED") {
    assert.equal(rejectedRes.errorCode, "CHAIN_REJECTED");
    assert(!rejectedRes.errorMessage.includes("AnchorError"));
  }

  // Transient RPC timeout exhausting maxTotalAttempts -> RETRY_EXHAUSTED
  const exhaustedStore = new InMemoryB2bWorkerStore([row]);
  const exhaustedRes = await processPendingB2bDecision({
    row,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    }),
    store: exhaustedStore,
    verifierWallet: VERIFIER_WALLET,
    sender: {
      async sendRecordPass() {
        throw new Error("fetch failed: ECONNRESET");
      },
      async sendRecordProvisionalFail() {
        throw new Error("unused");
      },
    },
    maxTotalAttempts: 2,
    retryOptions: { maxAttempts: 2, baseDelayMs: 0, sleep: async () => undefined },
  });
  assert.equal(exhaustedRes.outcome, "FAILED");
  if (exhaustedRes.outcome === "FAILED") {
    assert.equal(exhaustedRes.errorCode, "RETRY_EXHAUSTED");
    assert(!exhaustedRes.errorMessage.includes("ECONNRESET"));
  }

  // Lease already held by another worker -> LOCKED_BY_OTHER_WORKER
  const lockedStore = new InMemoryB2bWorkerStore([row]);
  lockedStore.allowClaim = false;
  const lockedRes = await processPendingB2bDecision({
    row,
    chainClient: makeChainClient({
      chainNowSec: Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000),
    }),
    store: lockedStore,
    verifierWallet: VERIFIER_WALLET,
    sender: {
      async sendRecordPass() {
        throw new Error("should not be called");
      },
      async sendRecordProvisionalFail() {
        throw new Error("should not be called");
      },
    },
  });
  assert.equal(lockedRes.outcome, "LOCKED_BY_OTHER_WORKER");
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

  // Even 2 hours past updatedAt (>60s stale window), auto-pass must wait for B2B execution.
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

  // Pending B2B PROVISIONAL_FAIL also waits for B2B execution rather than mentor queue.
  const failRoute = classifyCommitmentReviewRoute({
    courseId: COURSE_ID,
    cohort,
    commitment,
    chainNow: Math.floor(Date.parse("2027-01-15T01:00:00Z") / 1000),
    now: new Date("2027-01-15T01:00:00Z"),
    submissions: [],
    milestones: [],
    decisions: [
      {
        ...staleB2bPass,
        action: "RECORD_PROVISIONAL_FAIL",
        outcome: "FAIL",
      },
    ],
  });
  assert.equal(failRoute.route, "NO_ACTION");
  if (failRoute.route === "NO_ACTION") {
    assert.equal(failRoute.reason, "Waiting for B2B decision execution.");
  }
});
