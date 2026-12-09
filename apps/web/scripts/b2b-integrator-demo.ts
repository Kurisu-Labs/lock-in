import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { createDeterministicEd25519Keypair } from "../lib/b2b/attestation";
import { type B2bSubmitResult, createLockInB2bClient } from "../lib/b2b/sdk";
import {
  type B2bIssuerRecord,
  type B2bVerifierDeps,
  MemoryB2bAttestationStore,
  MemoryB2bIssuerRegistry,
  respondToB2bAttestation,
} from "../lib/server/b2b-verifier";
import type {
  ChainClient,
  OnChainCohortState,
  OnChainCommitment,
} from "../lib/server/solana";

export interface B2bDemoStepSummary {
  step: string;
  status: number;
  outcome: string;
  attempts: number;
  reviewDecisionId: string | null;
}

export interface B2bDemoReport {
  issuerId: string;
  issuerPublicKey: string;
  steps: B2bDemoStepSummary[];
  totalRecordedAttestations: number;
  totalConfirmedDecisions: number;
}

const DEMO_NOW = "2027-01-14T12:10:00Z";
const DEMO_COHORT_ADDRESS = "ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1";
const DEMO_COHORT_ID = "d36650cf-1497-4f5a-8b15-2fc7d28db6e4";
const DEMO_COURSE_ID = "9e3e183e-c378-47c5-a189-24a546c2ebd1";
const DEMO_RUBRIC_VERSION = "solana-foundations-v1";
const DEMO_LEARNER_ONE = "AG9ZypHFV3vz2dJXomiDvyNDFkCyXHp83yFodCqFJDWM";
const DEMO_COMMITMENT_ONE = "7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D";
const DEMO_LEARNER_TWO = "6F4N8mK2qR9sT1vW3xY5zA7bC9dE2fG4hJ6kL8mN1pQ2";
const DEMO_COMMITMENT_TWO = "5K6L7M8N9P1Q2R3S4T5U6V7W8X9Y1Z2A3B4C5D6E7F8G";

function summarize(step: string, result: B2bSubmitResult): B2bDemoStepSummary {
  if (result.ok) {
    return {
      step,
      status: result.status,
      outcome: `${result.data.status} (${result.data.action}, ${result.data.txStatus})`,
      attempts: result.attempts,
      reviewDecisionId: result.data.reviewDecisionId,
    };
  }
  return {
    step,
    status: result.status,
    outcome: `REJECTED (${result.code})`,
    attempts: result.attempts,
    reviewDecisionId: null,
  };
}

/**
 * Runs a self-contained simulated B2B integrator workflow using the thin SDK client
 * against Lock-In's internal B2B verifier route handler.
 */
export async function runB2bIntegratorDemo(): Promise<B2bDemoReport> {
  const activeKey = createDeterministicEd25519Keypair("lock-in:b4-03:demo-issuer:active:v1");
  const revokedKey = createDeterministicEd25519Keypair("lock-in:b4-03:demo-issuer:revoked:v1");

  const issuers: B2bIssuerRecord[] = [
    {
      issuerId: "partner-solana-guild-devnet",
      label: "Simulated Solana Guild LMS (Devnet)",
      publicKey: activeKey.publicKeyBase58,
      status: "ACTIVE",
      revokedAt: null,
      allowedClusters: ["devnet"],
      allowedCohortAddresses: [DEMO_COHORT_ADDRESS],
      allowedCourseIds: [DEMO_COURSE_ID],
      allowedPolicyVersions: ["v2"],
    },
    {
      issuerId: "partner-revoked-devnet",
      label: "Revoked Simulated Partner (Devnet)",
      publicKey: revokedKey.publicKeyBase58,
      status: "REVOKED",
      revokedAt: "2027-01-10T00:00:00Z",
      allowedClusters: ["devnet"],
      allowedCohortAddresses: [DEMO_COHORT_ADDRESS],
      allowedCourseIds: [DEMO_COURSE_ID],
      allowedPolicyVersions: ["v2"],
    },
  ];

  const cohort: OnChainCohortState = {
    programId: "Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM",
    cohortAddress: DEMO_COHORT_ADDRESS,
    cohortId: DEMO_COHORT_ID,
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
    rubricVersion: DEMO_RUBRIC_VERSION,
    verifier: "5E6F7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B",
    appealReviewer: "9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D2E3F",
    enrolledCount: 2,
    enrollmentPaused: false,
    policyVersion: "v2",
  };

  const commitmentsByLearner = new Map<string, OnChainCommitment>([
    [
      DEMO_LEARNER_ONE,
      {
        address: DEMO_COMMITMENT_ONE,
        policyAddress: DEMO_COHORT_ADDRESS,
        learner: DEMO_LEARNER_ONE,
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
      },
    ],
    [
      DEMO_LEARNER_TWO,
      {
        address: DEMO_COMMITMENT_TWO,
        policyAddress: DEMO_COHORT_ADDRESS,
        learner: DEMO_LEARNER_TWO,
        principal: BigInt(20_000_000),
        state: "ACTIVE",
        outcome: null,
        funds: null,
        lockedAt: Math.floor(Date.parse("2027-01-01T11:00:00Z") / 1000),
        cutoffAt: Math.floor(Date.parse("2027-01-15T00:00:00Z") / 1000),
        reviewDueAt: Math.floor(Date.parse("2027-01-17T00:00:00Z") / 1000),
        finalizedAt: null,
        settledAt: null,
        withdrawnAt: null,
        appealClosesAt: null,
        appealReviewDueAt: null,
      },
    ],
  ]);

  const chainClient: ChainClient = {
    async getCohort(cohortAddress: string) {
      return cohortAddress === DEMO_COHORT_ADDRESS ? cohort : null;
    },
    async getPermitAndCommitment(_cohortAddress: string, wallet: string) {
      return { hasPermit: true, commitment: commitmentsByLearner.get(wallet) ?? null };
    },
    async getChainUnixTime() {
      return Math.floor(Date.parse(DEMO_NOW) / 1000);
    },
  };

  const store = new MemoryB2bAttestationStore();
  let failLearnerTwoOnce = true;

  const deps: B2bVerifierDeps = {
    cluster: "devnet",
    issuerRegistry: new MemoryB2bIssuerRegistry(issuers),
    chainClient,
    store,
    executor: {
      verifierWallet: cohort.verifier,
      async executeDecision({ attestation }) {
        if (attestation.commitmentAddress === DEMO_COMMITMENT_TWO && failLearnerTwoOnce) {
          failLearnerTwoOnce = false;
          throw new Error("Simulated transient Devnet RPC timeout");
        }
        return {
          txStatus: "CONFIRMED",
          txSignature: `demoSig_${attestation.decisionId.replace(/-/g, "").slice(0, 32)}`,
        };
      },
    },
    resolveApprovedCourseIdForCohort(cohortAddress: string) {
      return cohortAddress === DEMO_COHORT_ADDRESS ? DEMO_COURSE_ID : null;
    },
    now: () => new Date(DEMO_NOW),
  };

  const inProcessFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const request = new NextRequest(url, {
      method: init?.method ?? "POST",
      headers: init?.headers as HeadersInit | undefined,
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    return respondToB2bAttestation(request, deps);
  };

  const activeClient = createLockInB2bClient({
    baseUrl: "http://127.0.0.1:3000",
    issuerId: "partner-solana-guild-devnet",
    privateKey: activeKey.privateKey,
    fetchImpl: inProcessFetch,
    retryDelayMs: 0,
    now: () => new Date(DEMO_NOW),
  });

  const revokedClient = createLockInB2bClient({
    baseUrl: "http://127.0.0.1:3000",
    issuerId: "partner-revoked-devnet",
    privateKey: revokedKey.privateKey,
    fetchImpl: inProcessFetch,
    retryDelayMs: 0,
    now: () => new Date(DEMO_NOW),
  });

  const steps: B2bDemoStepSummary[] = [];

  // 1. Valid signed PASS attestation -> 201 ACCEPTED
  const validSigned = activeClient.buildAndSign({
    cluster: "devnet",
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01",
    commitmentAddress: DEMO_COMMITMENT_ONE,
    learnerWallet: DEMO_LEARNER_ONE,
    cohortAddress: DEMO_COHORT_ADDRESS,
    cohortId: DEMO_COHORT_ID,
    courseId: DEMO_COURSE_ID,
    policyVersion: "v2",
    rubricVersion: DEMO_RUBRIC_VERSION,
    outcome: "PASS",
    reason: "Passed partner LMS final rubric checks.",
    evaluatedAt: "2027-01-14T12:00:00Z",
    issuedAt: "2027-01-14T12:05:00Z",
    expiresAt: "2027-01-14T18:05:00Z",
  });
  steps.push(summarize("1. Valid signed PASS", await activeClient.submitSigned(validSigned)));

  // 2. Identical replay -> 200 REPLAYED (same reviewDecisionId, zero duplicate decisions)
  steps.push(summarize("2. Identical replay", await activeClient.submitSigned(validSigned)));

  // 3. Transient 503 -> SDK retries automatically with same decisionId and succeeds on attempt 2
  const retryResult = await activeClient.submitResult({
    cluster: "devnet",
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c22",
    commitmentAddress: DEMO_COMMITMENT_TWO,
    learnerWallet: DEMO_LEARNER_TWO,
    cohortAddress: DEMO_COHORT_ADDRESS,
    cohortId: DEMO_COHORT_ID,
    courseId: DEMO_COURSE_ID,
    policyVersion: "v2",
    rubricVersion: DEMO_RUBRIC_VERSION,
    outcome: "PROVISIONAL_FAIL",
    reason: "Missing required partner project deliverable.",
    evaluatedAt: "2027-01-14T12:00:00Z",
    issuedAt: "2027-01-14T12:05:00Z",
    expiresAt: "2027-01-14T18:05:00Z",
  });
  steps.push(summarize("3. Transient 503 auto-retry", retryResult.result));

  // 4. Tampered signature -> 401 INVALID_ATTESTATION_SIGNATURE (not retried)
  const tamperedBytes = Buffer.from(validSigned.signature, "base64");
  tamperedBytes[0] ^= 0xff;
  steps.push(
    summarize(
      "4. Tampered signature",
      await activeClient.submitSigned({
        attestation: validSigned.attestation,
        signature: tamperedBytes.toString("base64"),
      }),
    ),
  );

  // 5. Revoked issuer -> 403 ISSUER_REVOKED (not retried)
  const revokedRes = await revokedClient.submitResult({
    cluster: "devnet",
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c33",
    commitmentAddress: DEMO_COMMITMENT_ONE,
    learnerWallet: DEMO_LEARNER_ONE,
    cohortAddress: DEMO_COHORT_ADDRESS,
    cohortId: DEMO_COHORT_ID,
    courseId: DEMO_COURSE_ID,
    policyVersion: "v2",
    rubricVersion: DEMO_RUBRIC_VERSION,
    outcome: "PASS",
    reason: "Submitted from a revoked partner key.",
    evaluatedAt: "2027-01-14T12:00:00Z",
    issuedAt: "2027-01-14T12:05:00Z",
    expiresAt: "2027-01-14T18:05:00Z",
  });
  steps.push(summarize("5. Revoked issuer", revokedRes.result));

  // 6. Conflicting replay (same decisionId, different outcome) -> 409 ATTESTATION_CONFLICT
  const conflictingRes = await activeClient.submitResult({
    cluster: "devnet",
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01",
    commitmentAddress: DEMO_COMMITMENT_ONE,
    learnerWallet: DEMO_LEARNER_ONE,
    cohortAddress: DEMO_COHORT_ADDRESS,
    cohortId: DEMO_COHORT_ID,
    courseId: DEMO_COURSE_ID,
    policyVersion: "v2",
    rubricVersion: DEMO_RUBRIC_VERSION,
    outcome: "PROVISIONAL_FAIL",
    reason: "Conflicting outcome for existing decisionId.",
    evaluatedAt: "2027-01-14T12:00:00Z",
    issuedAt: "2027-01-14T12:05:00Z",
    expiresAt: "2027-01-14T18:05:00Z",
  });
  steps.push(summarize("6. Conflicting replay", conflictingRes.result));

  // 7. Policy mismatch -> 422 POLICY_MISMATCH
  const policyMismatchRes = await activeClient.submitResult({
    cluster: "devnet",
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c44",
    commitmentAddress: DEMO_COMMITMENT_ONE,
    learnerWallet: DEMO_LEARNER_ONE,
    cohortAddress: DEMO_COHORT_ADDRESS,
    cohortId: DEMO_COHORT_ID,
    courseId: DEMO_COURSE_ID,
    policyVersion: "v1",
    rubricVersion: DEMO_RUBRIC_VERSION,
    outcome: "PASS",
    reason: "Submitted with mismatched v1 policy.",
    evaluatedAt: "2027-01-14T12:00:00Z",
    issuedAt: "2027-01-14T12:05:00Z",
    expiresAt: "2027-01-14T18:05:00Z",
  });
  steps.push(summarize("7. Policy mismatch", policyMismatchRes.result));

  const totalConfirmedDecisions = store.reviewDecisions.filter(
    (entry) => entry.txStatus === "CONFIRMED",
  ).length;

  return {
    issuerId: activeClient.issuerId,
    issuerPublicKey: activeClient.publicKey,
    steps,
    totalRecordedAttestations: store.getAttestationCount(),
    totalConfirmedDecisions,
  };
}

const isEntrypoint =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isEntrypoint) {
  runB2bIntegratorDemo()
    .then((report) => {
      console.log(`Lock-In B2B Integrator Demo (issuer: ${report.issuerId})`);
      console.log(`Registered Ed25519 public key: ${report.issuerPublicKey}\n`);
      for (const step of report.steps) {
        const decisionNote = step.reviewDecisionId
          ? ` | decision=${step.reviewDecisionId}`
          : "";
        console.log(
          `${step.step}: HTTP ${step.status} -> ${step.outcome} (attempts=${step.attempts}${decisionNote})`,
        );
      }
      console.log(
        `\nSummary: ${report.totalRecordedAttestations} recorded attestations, ${report.totalConfirmedDecisions} confirmed verifier decisions.`,
      );
    })
    .catch((error) => {
      console.error("B2B integrator demo failed:", error);
      process.exitCode = 1;
    });
}
