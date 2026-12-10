import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST as deployedAttestationRoute } from "../app/v1/internal/b2b/attestations/route";
import {
  type B2bAttestationPayload,
  createDeterministicEd25519Keypair,
  signB2bAttestation,
} from "../lib/b2b/attestation";
import {
  type B2bIssuerRecord,
  type B2bVerifierDeps,
  MemoryB2bAttestationStore,
  MemoryB2bIssuerRegistry,
  verifyAndRecordB2bAttestation,
} from "../lib/server/b2b-verifier";
import {
  type ChainClient,
  ChainUnavailableError,
  type OnChainCohortState,
  type OnChainCommitment,
} from "../lib/server/solana";

interface B2bFixtureFile {
  referenceNow: string;
  expectedPolicy: {
    cluster: "devnet" | "localnet";
    cohortAddress: string;
    cohortId: string;
    courseId: string;
    policyVersion: "v1" | "v2";
    rubricVersion: string;
  };
  issuers: B2bIssuerRecord[];
  cases: Record<
    string,
    {
      expectedHttpStatus: number;
      expectedCode: string | null;
      canonicalHash: string;
      request: {
        attestation: B2bAttestationPayload;
        signature: string;
      };
    }
  >;
}

const FIXTURE_PATH = resolve(process.cwd(), "../../contracts/fixtures/b2b-attestations.json");
const FIXTURES = JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as B2bFixtureFile;

const ACTIVE_KEYPAIR = createDeterministicEd25519Keypair(
  "lock-in:b4-01:fixture-issuer:active:v1",
);

function buildMockCohort(overrides: Partial<OnChainCohortState> = {}): OnChainCohortState {
  return {
    programId: "Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM",
    cohortAddress: FIXTURES.expectedPolicy.cohortAddress,
    cohortId: FIXTURES.expectedPolicy.cohortId,
    operator: "5E6F7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B",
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
    rubricVersion: FIXTURES.expectedPolicy.rubricVersion,
    verifier: "5E6F7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B",
    appealReviewer: "9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D2E3F",
    enrolledCount: 1,
    enrollmentPaused: false,
    policyVersion: FIXTURES.expectedPolicy.policyVersion,
    ...overrides,
  };
}

function buildMockCommitment(overrides: Partial<OnChainCommitment> = {}): OnChainCommitment {
  const validAtt = FIXTURES.cases.valid.request.attestation;
  return {
    address: validAtt.commitmentAddress,
    policyAddress: validAtt.cohortAddress,
    learner: validAtt.learnerWallet,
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

function createHarness(options?: {
  cohort?: OnChainCohortState | null;
  commitment?: OnChainCommitment | null;
  chainNow?: number;
  throwChainUnavailable?: boolean;
  failExecutionOnce?: boolean;
}) {
  const store = new MemoryB2bAttestationStore();
  let executedCalls = 0;
  let failedOnce = false;
  const cohort = options?.cohort === undefined ? buildMockCohort() : options.cohort;
  const commitment =
    options?.commitment === undefined ? buildMockCommitment() : options.commitment;
  const chainNow =
    options?.chainNow ?? Math.floor(Date.parse(FIXTURES.referenceNow) / 1000);

  const chainClient: ChainClient = {
    async getCohort() {
      if (options?.throwChainUnavailable) throw new ChainUnavailableError();
      return cohort;
    },
    async getPermitAndCommitment() {
      if (options?.throwChainUnavailable) throw new ChainUnavailableError();
      return { hasPermit: true, commitment };
    },
    async getChainUnixTime() {
      if (options?.throwChainUnavailable) throw new ChainUnavailableError();
      return chainNow;
    },
  };

  const deps: B2bVerifierDeps = {
    cluster: FIXTURES.expectedPolicy.cluster,
    issuerRegistry: new MemoryB2bIssuerRegistry(FIXTURES.issuers),
    chainClient,
    store,
    executor: {
      verifierWallet: "5E6F7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B",
      async executeDecision({ action }) {
        executedCalls += 1;
        if (options?.failExecutionOnce && !failedOnce) {
          failedOnce = true;
          throw new Error("Simulated RPC send timeout");
        }
        return {
          txStatus: "CONFIRMED",
          txSignature:
            action === "RECORD_PASS"
              ? "5MDYvuEstzyFwk4ZT62SQ2yxXpe91DLPaK81opFmcTpS8jL3zbAHj6zXXrtGirXYkgufiHoBRGPYfLpCp6Kq2viZ"
              : "3K8GvuEstzyFwk4ZT62SQ2yxXpe91DLPaK81opFmcTpS8jL3zbAHj6zXXrtGirXYkgufiHoBRGPYfLpCp6Kq9xAb",
        };
      },
    },
    resolveApprovedCourseIdForCohort(cohortAddress: string) {
      return cohortAddress === FIXTURES.expectedPolicy.cohortAddress
        ? FIXTURES.expectedPolicy.courseId
        : null;
    },
    now: () => new Date(FIXTURES.referenceNow),
  };

  return {
    deps,
    store,
    getExecutedCalls: () => executedCalls,
  };
}

test("B4-02 valid attestation records one decision; identical replay returns 200; conflicting replay returns 409", async () => {
  const { deps, store, getExecutedCalls } = createHarness();

  const accepted = await verifyAndRecordB2bAttestation(FIXTURES.cases.valid.request, deps);
  assert.equal(accepted.ok, true);
  if (!accepted.ok) return;
  assert.equal(accepted.status, 201);
  assert.equal(accepted.body.status, "ACCEPTED");
  assert.equal(accepted.body.replayed, false);
  assert.equal(accepted.body.action, "RECORD_PASS");
  assert.equal(accepted.body.txStatus, "CONFIRMED");
  assert.equal(accepted.body.canonicalHash, FIXTURES.cases.valid.canonicalHash);
  assert.equal(getExecutedCalls(), 1);
  assert.equal(store.reviewDecisions.length, 1);
  assert.equal(store.getAttestationCount(), 1);

  const replayed = await verifyAndRecordB2bAttestation(
    FIXTURES.cases.identicalReplay.request,
    deps,
  );
  assert.equal(replayed.ok, true);
  if (!replayed.ok) return;
  assert.equal(replayed.status, 200);
  assert.equal(replayed.body.status, "REPLAYED");
  assert.equal(replayed.body.replayed, true);
  assert.equal(replayed.body.reviewDecisionId, accepted.body.reviewDecisionId);
  assert.equal(getExecutedCalls(), 1);
  assert.equal(store.reviewDecisions.length, 1);

  const conflict = await verifyAndRecordB2bAttestation(
    FIXTURES.cases.conflictingReplay.request,
    deps,
  );
  assert.equal(conflict.ok, false);
  if (conflict.ok) return;
  assert.equal(conflict.status, 409);
  assert.equal(conflict.code, "ATTESTATION_CONFLICT");
  assert.equal(getExecutedCalls(), 1);
  assert.equal(store.reviewDecisions.length, 1);

  // A different decisionId for the same already-decided commitment must also be rejected.
  const secondDecisionAttestation: B2bAttestationPayload = {
    ...FIXTURES.cases.valid.request.attestation,
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c99",
  };
  const { signature } = signB2bAttestation(
    secondDecisionAttestation,
    ACTIVE_KEYPAIR.privateKey,
  );
  const duplicateCommitment = await verifyAndRecordB2bAttestation(
    { attestation: secondDecisionAttestation, signature },
    deps,
  );
  assert.equal(duplicateCommitment.ok, false);
  if (duplicateCommitment.ok) return;
  assert.equal(duplicateCommitment.status, 409);
  assert.equal(duplicateCommitment.code, "COMMITMENT_ALREADY_DECIDED");
  assert.equal(getExecutedCalls(), 1);
  assert.equal(store.reviewDecisions.length, 1);
});

test("B4-02 all rejected contract fixtures create zero review decisions and zero verifier executions", async () => {
  const rejectedCases = [
    "invalidSignature",
    "unregisteredIssuer",
    "revokedIssuer",
    "expired",
    "policyMismatch",
  ] as const;

  for (const name of rejectedCases) {
    const { deps, store, getExecutedCalls } = createHarness();
    const fixture = FIXTURES.cases[name];
    const result = await verifyAndRecordB2bAttestation(fixture.request, deps);
    assert.equal(result.ok, false, `${name} should be rejected`);
    if (result.ok) continue;
    assert.equal(result.status, fixture.expectedHttpStatus, `${name} status`);
    assert.equal(result.code, fixture.expectedCode, `${name} code`);
    assert.equal(getExecutedCalls(), 0, `${name} must not call verifier`);
    assert.equal(store.reviewDecisions.length, 0, `${name} must not create review_decisions`);
    assert.equal(store.getAttestationCount(), 0, `${name} must not persist b2b_attestations`);
  }
});

test("B4-02 supports PROVISIONAL_FAIL, checks commitment state & cutoff, and blocks CR/LF injection", async () => {
  const { deps, store, getExecutedCalls } = createHarness();
  const provisionalFailPayload: B2bAttestationPayload = {
    ...FIXTURES.cases.valid.request.attestation,
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c11",
    outcome: "PROVISIONAL_FAIL",
    reason: "Required final artifact missing in partner review.",
  };
  const { signature } = signB2bAttestation(
    provisionalFailPayload,
    ACTIVE_KEYPAIR.privateKey,
  );
  const res = await verifyAndRecordB2bAttestation(
    { attestation: provisionalFailPayload, signature },
    deps,
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.status, 201);
  assert.equal(res.body.action, "RECORD_PROVISIONAL_FAIL");
  assert.equal(res.body.outcome, "PROVISIONAL_FAIL");
  assert.equal(getExecutedCalls(), 1);
  assert.equal(store.reviewDecisions[0]?.outcome, "FAIL");

  // Non-ACTIVE commitment on chain -> 409 COMMITMENT_NOT_ACTIVE.
  const settledHarness = createHarness({
    commitment: buildMockCommitment({ state: "SETTLED", outcome: "PASS" }),
  });
  const settledRes = await verifyAndRecordB2bAttestation(
    FIXTURES.cases.valid.request,
    settledHarness.deps,
  );
  assert.equal(settledRes.ok, false);
  if (!settledRes.ok) {
    assert.equal(settledRes.status, 409);
    assert.equal(settledRes.code, "COMMITMENT_NOT_ACTIVE");
  }
  assert.equal(settledHarness.store.reviewDecisions.length, 0);

  // PASS evaluated at/after cutoff -> 422 POLICY_MISMATCH.
  const latePassPayload: B2bAttestationPayload = {
    ...FIXTURES.cases.valid.request.attestation,
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c12",
    evaluatedAt: "2027-01-15T00:00:00Z",
    issuedAt: "2027-01-15T00:05:00Z",
    expiresAt: "2027-01-15T06:05:00Z",
  };
  const lateSig = signB2bAttestation(latePassPayload, ACTIVE_KEYPAIR.privateKey).signature;
  const lateHarness = createHarness({
    chainNow: Math.floor(Date.parse("2027-01-15T00:10:00Z") / 1000),
  });
  lateHarness.deps.now = () => new Date("2027-01-15T00:10:00Z");
  const lateRes = await verifyAndRecordB2bAttestation(
    { attestation: latePassPayload, signature: lateSig },
    lateHarness.deps,
  );
  assert.equal(lateRes.ok, false);
  if (!lateRes.ok) {
    assert.equal(lateRes.status, 422);
    assert.equal(lateRes.code, "POLICY_MISMATCH");
  }
  assert.equal(lateHarness.store.reviewDecisions.length, 0);

  // CR/LF injection in reason -> 400 BAD_REQUEST before signature check.
  const injectedRes = await verifyAndRecordB2bAttestation(
    {
      attestation: {
        ...FIXTURES.cases.valid.request.attestation,
        reason: "Line one\noutcome:PASS",
      },
      signature: FIXTURES.cases.valid.request.signature,
    },
    deps,
  );
  assert.equal(injectedRes.ok, false);
  if (!injectedRes.ok) {
    assert.equal(injectedRes.status, 400);
    assert.equal(injectedRes.code, "BAD_REQUEST");
  }
});

test("B4-02 fails closed on RPC outage (503) and allows safe retry with same decisionId after transient verifier failure", async () => {
  const rpcDownHarness = createHarness({ throwChainUnavailable: true });
  const rpcRes = await verifyAndRecordB2bAttestation(
    FIXTURES.cases.valid.request,
    rpcDownHarness.deps,
  );
  assert.equal(rpcRes.ok, false);
  if (!rpcRes.ok) {
    assert.equal(rpcRes.status, 503);
    assert.equal(rpcRes.code, "TEMPORARILY_UNAVAILABLE");
  }
  assert.equal(rpcDownHarness.store.reviewDecisions.length, 0);

  // First execution fails transiently -> 503, FAILED audit row kept, replay slot released.
  const flakyHarness = createHarness({ failExecutionOnce: true });
  const firstAttempt = await verifyAndRecordB2bAttestation(
    FIXTURES.cases.valid.request,
    flakyHarness.deps,
  );
  assert.equal(firstAttempt.ok, false);
  if (!firstAttempt.ok) {
    assert.equal(firstAttempt.status, 503);
    assert.equal(firstAttempt.code, "TEMPORARILY_UNAVAILABLE");
  }
  assert.equal(flakyHarness.store.reviewDecisions.length, 1);
  assert.equal(flakyHarness.store.reviewDecisions[0]?.txStatus, "FAILED");
  assert.equal(flakyHarness.store.getAttestationCount(), 0);

  // Retry with the exact same decisionId now succeeds cleanly!
  const retryAttempt = await verifyAndRecordB2bAttestation(
    FIXTURES.cases.valid.request,
    flakyHarness.deps,
  );
  assert.equal(retryAttempt.ok, true);
  if (!retryAttempt.ok) return;
  assert.equal(retryAttempt.status, 201);
  assert.equal(retryAttempt.body.status, "ACCEPTED");
  assert.equal(flakyHarness.store.getAttestationCount(), 1);
});


test("the deployed B2B route returns 503 when LOCKIN_B2B_INTERNAL_API_KEY is not configured", async () => {
  const prevKey = process.env.LOCKIN_B2B_INTERNAL_API_KEY;
  delete process.env.LOCKIN_B2B_INTERNAL_API_KEY;
  try {
    const response = await deployedAttestationRoute(
      new NextRequest("http://127.0.0.1:3000/v1/internal/b2b/attestations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(FIXTURES.cases.valid.request),
      }),
    );
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).code, "TEMPORARILY_UNAVAILABLE");
  } finally {
    if (prevKey !== undefined) {
      process.env.LOCKIN_B2B_INTERNAL_API_KEY = prevKey;
    }
  }
});
