import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import httpFixtures from "../../../contracts/fixtures/http.json";
import {
  type ConfirmedPassDecisionRow,
  type PassProofChainReader,
  type PassProofDecisionReader,
  type PassResolutionSource,
  buildDevnetAddressExplorerUrl,
  buildDevnetTxExplorerUrl,
  resolveMockPassProof,
  resolvePassProof,
} from "../lib/server/pass-proof";
import { ChainUnavailableError, type OnChainCommitment } from "../lib/server/solana";
import { createActiveCommitment, createTestCohortAndConfig, createTestWallet } from "./helpers";

class FakePassProofChainReader implements PassProofChainReader {
  commitments = new Map<string, OnChainCommitment>();
  policyMeta = new Map<string, { cohortId: string; rubricVersion: string }>();
  chainTxFallback = new Map<string, { signature: string; source: PassResolutionSource }>();
  failRpc = false;

  async getCommitmentByAddress(commitmentAddress: string): Promise<OnChainCommitment | null> {
    if (this.failRpc) throw new ChainUnavailableError("Simulated Devnet RPC outage");
    return this.commitments.get(commitmentAddress) ?? null;
  }

  async getPolicyMeta(
    policyAddress: string,
  ): Promise<{ cohortId: string; rubricVersion: string } | null> {
    return this.policyMeta.get(policyAddress) ?? null;
  }

  async findPassDecisionTransaction(
    commitmentAddress: string,
  ): Promise<{ signature: string; source: PassResolutionSource } | null> {
    return this.chainTxFallback.get(commitmentAddress) ?? null;
  }
}

class MemoryPassProofDecisionReader implements PassProofDecisionReader {
  rows: ConfirmedPassDecisionRow[] = [];

  async findConfirmedPassByCommitment(
    commitmentAddress: string,
  ): Promise<ConfirmedPassDecisionRow | null> {
    return this.rows.find((r) => r.commitmentAddress === commitmentAddress) ?? null;
  }

  async findConfirmedPassByDecisionId(
    decisionId: string,
  ): Promise<ConfirmedPassDecisionRow | null> {
    return this.rows.find((r) => r.id === decisionId) ?? null;
  }
}

test("Pass proof verifies confirmed initial PASS and appeal-overturned PASS with Devnet Explorer links", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const chainReader = new FakePassProofChainReader();
  const decisionReader = new MemoryPassProofDecisionReader();
  chainReader.policyMeta.set(cohort.cohortAddress, {
    cohortId: cohort.cohortId,
    rubricVersion: cohort.rubricVersion,
  });

  // 1. Confirmed initial PASS (SETTLED) looked up by commitment PDA and by decision UUID
  const initialWallet = createTestWallet();
  const initialBase = createActiveCommitment(cohort, initialWallet.address);
  const initialFinalizedAt = cohort.courseDeadlineAt + 3600;
  const initialSettledAt = initialFinalizedAt + 120;
  const initialPass: OnChainCommitment = {
    ...initialBase,
    state: "SETTLED",
    outcome: "PASS",
    funds: { refund: cohort.principal, slash: BigInt(0) },
    finalizedAt: initialFinalizedAt,
    settledAt: initialSettledAt,
  };
  chainReader.commitments.set(initialPass.address, initialPass);

  const initialDecisionId = randomUUID();
  const initialTxSig = "5InitialPassTxSig111111111111111111111111111111111111111111111111111111111";
  decisionReader.rows.push({
    id: initialDecisionId,
    commitmentAddress: initialPass.address,
    action: "RECORD_PASS",
    outcome: "PASS",
    txSignature: initialTxSig,
    rubricVersion: cohort.rubricVersion,
  });

  const byAddress = await resolvePassProof({
    rawId: initialPass.address,
    chainReader,
    decisionReader,
    config,
  });
  assert.equal(byAddress.status, "VERIFIED");
  if (byAddress.status !== "VERIFIED") return;
  assert.equal(byAddress.proof.courseTitle, config.course.title);
  assert.equal(byAddress.proof.rubricVersion, cohort.rubricVersion);
  assert.equal(byAddress.proof.learnerWallet, initialWallet.address);
  assert.equal(byAddress.proof.outcome, "PASS");
  assert.equal(byAddress.proof.resolutionSource, "INITIAL_REVIEW");
  assert.equal(
    byAddress.proof.commitmentExplorerUrl,
    buildDevnetAddressExplorerUrl(initialPass.address),
  );
  assert.equal(byAddress.proof.decisionTxExplorerUrl, buildDevnetTxExplorerUrl(initialTxSig));
  assert.equal(byAddress.proof.finalizedAt, "2027-01-15T01:00:00Z");
  assert.equal(byAddress.proof.settledAt, "2027-01-15T01:02:00Z");
  // Ensure no private fields leak on the public proof object.
  assert.equal("reason" in byAddress.proof, false);
  assert.equal("artifactUrl" in byAddress.proof, false);

  // Lookup by decision UUID resolves the exact same canonical proof.
  const byDecisionUuid = await resolvePassProof({
    rawId: initialDecisionId,
    chainReader,
    decisionReader,
    config,
  });
  assert.equal(byDecisionUuid.status, "VERIFIED");
  if (byDecisionUuid.status === "VERIFIED") {
    assert.equal(byDecisionUuid.proof.commitmentAddress, initialPass.address);
    assert.equal(byDecisionUuid.proof.decisionTxSignature, initialTxSig);
  }

  // 2. Confirmed appeal-overturned PASS (FINAL, not yet settled) + chain tx fallback when DB has no sig
  const appealWallet = createTestWallet();
  const appealBase = createActiveCommitment(cohort, appealWallet.address);
  const appealFinalizedAt = cohort.courseDeadlineAt + 7200;
  const appealPass: OnChainCommitment = {
    ...appealBase,
    state: "FINAL",
    outcome: "PASS",
    funds: { refund: cohort.principal, slash: BigInt(0) },
    finalizedAt: appealFinalizedAt,
    settledAt: null,
  };
  chainReader.commitments.set(appealPass.address, appealPass);

  const appealTxSig = "5AppealPassTxSig222222222222222222222222222222222222222222222222222222222";
  chainReader.chainTxFallback.set(appealPass.address, {
    signature: appealTxSig,
    source: "APPEAL_OVERTURNED",
  });

  const appealProof = await resolvePassProof({
    rawId: appealPass.address,
    chainReader,
    decisionReader: null,
    config,
  });
  assert.equal(appealProof.status, "VERIFIED");
  if (appealProof.status !== "VERIFIED") return;
  assert.equal(appealProof.proof.commitmentState, "FINAL");
  assert.equal(appealProof.proof.settledAt, null);
  assert.equal(appealProof.proof.resolutionSource, "APPEAL_OVERTURNED");
  assert.equal(appealProof.proof.decisionTxSignature, appealTxSig);
  assert.equal(appealProof.proof.decisionTxExplorerUrl, buildDevnetTxExplorerUrl(appealTxSig));
});

test("Pass proof rejects all non-PASS outcomes and never trusts stale DB rows over on-chain state", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const chainReader = new FakePassProofChainReader();
  const decisionReader = new MemoryPassProofDecisionReader();

  const cases: Array<{
    label: string;
    state: OnChainCommitment["state"];
    outcome: OnChainCommitment["outcome"];
    funds: OnChainCommitment["funds"];
  }> = [
    { label: "ACTIVE", state: "ACTIVE", outcome: null, funds: null },
    { label: "PROVISIONAL_FAIL", state: "PROVISIONAL_FAIL", outcome: null, funds: null },
    { label: "APPEALED", state: "APPEALED", outcome: null, funds: null },
    {
      label: "FINAL/FAIL",
      state: "FINAL",
      outcome: "FAIL",
      funds: { refund: BigInt("10000000"), slash: BigInt("10000000") },
    },
    {
      label: "SETTLED/FAIL",
      state: "SETTLED",
      outcome: "FAIL",
      funds: { refund: BigInt("10000000"), slash: BigInt("10000000") },
    },
    {
      label: "FINAL/CANCELLED",
      state: "FINAL",
      outcome: "CANCELLED",
      funds: { refund: cohort.principal, slash: BigInt(0) },
    },
    {
      label: "SETTLED/CANCELLED",
      state: "SETTLED",
      outcome: "CANCELLED",
      funds: { refund: cohort.principal, slash: BigInt(0) },
    },
  ];

  for (const item of cases) {
    const wallet = createTestWallet();
    const base = createActiveCommitment(cohort, wallet.address);
    const commitment: OnChainCommitment = {
      ...base,
      state: item.state,
      outcome: item.outcome,
      funds: item.funds,
      finalizedAt: item.state === "FINAL" || item.state === "SETTLED" ? base.cutoffAt + 10 : null,
      settledAt: item.state === "SETTLED" ? base.cutoffAt + 20 : null,
    };
    chainReader.commitments.set(commitment.address, commitment);

    // Even if a stale DB record existed claiming PASS, on-chain state rejects it.
    decisionReader.rows.push({
      id: randomUUID(),
      commitmentAddress: commitment.address,
      action: "RECORD_PASS",
      outcome: "PASS",
      txSignature: "5StaleTxSig",
      rubricVersion: cohort.rubricVersion,
    });

    const result = await resolvePassProof({
      rawId: commitment.address,
      chainReader,
      decisionReader,
      config,
    });
    assert.equal(result.status, "NOT_PASSED", `Expected NOT_PASSED for ${item.label}`);
    if (result.status === "NOT_PASSED") {
      assert.equal(result.commitmentState, item.state);
      assert.equal(result.outcome, item.outcome);
      assert.equal(
        result.commitmentExplorerUrl,
        buildDevnetAddressExplorerUrl(commitment.address),
      );
    }
  }
});

test("Pass proof handles missing IDs, invalid formats, RPC outages, and mock previews cleanly", async () => {
  const { config } = createTestCohortAndConfig();
  const chainReader = new FakePassProofChainReader();
  const decisionReader = new MemoryPassProofDecisionReader();

  // Invalid / unknown IDs return NOT_FOUND without throwing.
  for (const badId of [
    "",
    "   ",
    "not-a-valid-id",
    randomUUID(),
    Keypair.generate().publicKey.toBase58(),
  ]) {
    const res = await resolvePassProof({
      rawId: badId,
      chainReader,
      decisionReader,
      config,
    });
    assert.equal(res.status, "NOT_FOUND", `Expected NOT_FOUND for "${badId}"`);
  }

  // RPC outage returns UNAVAILABLE (distinct from NOT_FOUND).
  chainReader.failRpc = true;
  const outage = await resolvePassProof({
    rawId: Keypair.generate().publicKey.toBase58(),
    chainReader,
    decisionReader,
    config,
  });
  assert.equal(outage.status, "UNAVAILABLE");

  // Mock preview resolver covers PASS, appeal PASS, FAIL, and unknown ID.
  const mockPassAddress = httpFixtures.settledPass.response.body.commitment.address;
  assert.equal(resolveMockPassProof(mockPassAddress, config).status, "VERIFIED");
  const mockAppeal = resolveMockPassProof("mock-appeal-pass", config);
  assert.equal(mockAppeal.status, "VERIFIED");
  if (mockAppeal.status === "VERIFIED") {
    assert.equal(mockAppeal.proof.resolutionSource, "APPEAL_OVERTURNED");
  }
  assert.equal(resolveMockPassProof("mock-fail", config).status, "NOT_PASSED");
  assert.equal(resolveMockPassProof("does-not-exist", config).status, "NOT_FOUND");
});
