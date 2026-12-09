import assert from "node:assert/strict";
import test from "node:test";
import { createDeterministicEd25519Keypair } from "../lib/b2b/attestation";
import { createLockInB2bClient } from "../lib/b2b/sdk";
import { runB2bIntegratorDemo } from "../scripts/b2b-integrator-demo";

const DEMO_KEY = createDeterministicEd25519Keypair("lock-in:b4-03:sdk-unit-test:v1");

const SAMPLE_INPUT = {
  cluster: "devnet" as const,
  decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01",
  commitmentAddress: "7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D",
  learnerWallet: "AG9ZypHFV3vz2dJXomiDvyNDFkCyXHp83yFodCqFJDWM",
  cohortAddress: "ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1",
  cohortId: "d36650cf-1497-4f5a-8b15-2fc7d28db6e4",
  courseId: "9e3e183e-c378-47c5-a189-24a546c2ebd1",
  policyVersion: "v2" as const,
  rubricVersion: "solana-foundations-v1",
  outcome: "PASS" as const,
  reason: "Verified unit test completion.",
  evaluatedAt: "2027-01-14T12:00:00Z",
  issuedAt: "2027-01-14T12:05:00Z",
  expiresAt: "2027-01-14T18:05:00Z",
};

test("B4-03 thin SDK builds, signs, locally verifies, and retries only transient 503 with same decisionId", async () => {
  const seenDecisionIds: string[] = [];
  const seenSignatures: string[] = [];
  let callCount = 0;

  const mockFetch: typeof fetch = async (_url, init) => {
    callCount += 1;
    const parsed = JSON.parse(String(init?.body)) as {
      attestation: { decisionId: string; commitmentAddress: string; issuerId: string; outcome: "PASS" };
      signature: string;
    };
    seenDecisionIds.push(parsed.attestation.decisionId);
    seenSignatures.push(parsed.signature);

    if (callCount === 1) {
      return new Response(
        JSON.stringify({
          code: "TEMPORARILY_UNAVAILABLE",
          message: "Transient RPC timeout.",
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({
        status: "ACCEPTED",
        replayed: false,
        decisionId: parsed.attestation.decisionId,
        reviewDecisionId: "b8c4e5f1-2345-4678-9abc-def012345678",
        issuerId: parsed.attestation.issuerId,
        commitmentAddress: parsed.attestation.commitmentAddress,
        outcome: parsed.attestation.outcome,
        action: "RECORD_PASS",
        txStatus: "CONFIRMED",
        txSignature: "5MDYvuEstzyFwk4ZT62SQ2yxXpe91DLPaK81opFmcTpS8jL3zbAHj6zXXrtGirXYkgufiHoBRGPYfLpCp6Kq2viZ",
        canonicalHash: "a".repeat(64),
        recordedAt: "2027-01-14T12:10:00Z",
      }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    );
  };

  const client = createLockInB2bClient({
    baseUrl: "http://127.0.0.1:3000",
    issuerId: "partner-solana-guild-devnet",
    privateKey: DEMO_KEY.privateKey,
    fetchImpl: mockFetch,
    maxRetries: 2,
    retryDelayMs: 0,
  });

  const signed = client.buildAndSign(SAMPLE_INPUT);
  assert.equal(client.verifyLocally(signed), true);
  assert.equal(client.verifyLocally(signed, DEMO_KEY.publicKeyBase58), true);

  const result = await client.submitSigned(signed);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.status, 201);
  assert.equal(result.attempts, 2);
  assert.deepEqual(seenDecisionIds, [SAMPLE_INPUT.decisionId, SAMPLE_INPUT.decisionId]);
  assert.deepEqual(seenSignatures, [signed.signature, signed.signature]);
});

test("B4-03 thin SDK never retries deterministic 4xx rejections", async () => {
  let calls = 0;
  const client = createLockInB2bClient({
    baseUrl: "http://127.0.0.1:3000",
    issuerId: "partner-solana-guild-devnet",
    privateKey: DEMO_KEY.privateKey,
    maxRetries: 3,
    retryDelayMs: 0,
    fetchImpl: async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          code: "ISSUER_REVOKED",
          message: "Attestation issuer has been revoked.",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  const { result } = await client.submitResult(SAMPLE_INPUT);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 403);
  assert.equal(result.code, "ISSUER_REVOKED");
  assert.equal(result.retryable, false);
  assert.equal(result.attempts, 1);
  assert.equal(calls, 1);
});

test("B4-03 simulated integrator demo runs accepted, replayed, auto-retried, and rejected cases cleanly", async () => {
  const report = await runB2bIntegratorDemo();
  assert.equal(report.steps.length, 7);
  assert.equal(report.steps[0]?.status, 201);
  assert.equal(report.steps[1]?.status, 200);
  assert.equal(report.steps[0]?.reviewDecisionId, report.steps[1]?.reviewDecisionId);
  assert.equal(report.steps[2]?.status, 201);
  assert.equal(report.steps[2]?.attempts, 2);
  assert.equal(report.steps[3]?.status, 401);
  assert.equal(report.steps[4]?.status, 403);
  assert.equal(report.steps[5]?.status, 409);
  assert.equal(report.steps[6]?.status, 422);
  assert.equal(report.totalRecordedAttestations, 2);
  assert.equal(report.totalConfirmedDecisions, 2);
});
