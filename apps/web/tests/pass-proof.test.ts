import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { BN, Program } from "@anchor-lang/core";
import {
  type AccountInfo,
  Connection,
  Keypair,
  MessageV0,
  PublicKey,
  TransactionInstruction,
  type VersionedTransactionResponse,
} from "@solana/web3.js";
import type { LockIn } from "../../../contracts/anchor/lock_in";
import lockInIdl from "../../../contracts/anchor/lock_in.json";
import httpFixtures from "../../../contracts/fixtures/http.json";
import { uuidToBytes16 } from "../lib/server/crypto";
import {
  type ConfirmedPassDecisionRow,
  type PassProofChainReader,
  type PassProofConnectionLike,
  type PassProofDecisionReader,
  type PassResolutionSource,
  SolanaPassProofChainReader,
  buildApprovedCohortMappings,
  buildDevnetAddressExplorerUrl,
  buildDevnetTxExplorerUrl,
  resolveMockPassProof,
  resolvePassProof,
} from "../lib/server/pass-proof";
import {
  ChainUnavailableError,
  type OnChainCommitment,
  deriveCommitmentPda,
  derivePolicyPda,
} from "../lib/server/solana";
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

test("Pass proof rejects PASS commitments from unmapped cohorts and uses approved cohort-to-course mappings", async () => {
  const { cohort: mappedCohort, config } = createTestCohortAndConfig();
  const chainReader = new FakePassProofChainReader();
  const wallet = createTestWallet();

  // 1. PASS commitment belonging to a different cohort NOT in the approved mapping -> NOT_FOUND
  const unmappedCohort = {
    ...mappedCohort,
    cohortAddress: Keypair.generate().publicKey.toBase58(),
    cohortId: randomUUID(),
    rubricVersion: "other-course-v1",
  };
  chainReader.policyMeta.set(unmappedCohort.cohortAddress, {
    cohortId: unmappedCohort.cohortId,
    rubricVersion: unmappedCohort.rubricVersion,
  });
  const unmappedPass: OnChainCommitment = {
    ...createActiveCommitment(unmappedCohort, wallet.address),
    state: "SETTLED",
    outcome: "PASS",
    funds: { refund: unmappedCohort.principal, slash: BigInt(0) },
    finalizedAt: unmappedCohort.courseDeadlineAt + 10,
    settledAt: unmappedCohort.courseDeadlineAt + 20,
  };
  chainReader.commitments.set(unmappedPass.address, unmappedPass);

  const rejectedUnmapped = await resolvePassProof({
    rawId: unmappedPass.address,
    chainReader,
    decisionReader: null,
    config,
  });
  assert.equal(rejectedUnmapped.status, "NOT_FOUND");

  // 2. Second approved cohort mapped via LOCKIN_VERIFIED_COHORT_COURSES_JSON resolves its own course title
  const secondCohortPolicy = Keypair.generate().publicKey.toBase58();
  const secondCohortId = randomUUID();
  const secondCohort = {
    ...mappedCohort,
    cohortAddress: secondCohortPolicy,
    cohortId: secondCohortId,
    rubricVersion: "anchor-security-v1",
  };
  chainReader.policyMeta.set(secondCohortPolicy, {
    cohortId: secondCohortId,
    rubricVersion: secondCohort.rubricVersion,
  });
  const secondPass: OnChainCommitment = {
    ...createActiveCommitment(secondCohort, wallet.address),
    state: "SETTLED",
    outcome: "PASS",
    funds: { refund: secondCohort.principal, slash: BigInt(0) },
    finalizedAt: secondCohort.courseDeadlineAt + 10,
    settledAt: secondCohort.courseDeadlineAt + 20,
  };
  chainReader.commitments.set(secondPass.address, secondPass);

  const mappings = buildApprovedCohortMappings(
    config,
    JSON.stringify([
      {
        policyAddress: secondCohortPolicy,
        cohortId: secondCohortId,
        courseId: "22222222-3333-4444-8555-666666666666",
        courseTitle: "Anchor Security Bootcamp",
        courseUrl: "/courses/anchor-security-bootcamp",
      },
    ]),
  );

  const secondProof = await resolvePassProof({
    rawId: secondPass.address,
    chainReader,
    decisionReader: null,
    config,
    approvedCohorts: mappings,
  });
  assert.equal(secondProof.status, "VERIFIED");
  if (secondProof.status === "VERIFIED") {
    assert.equal(secondProof.proof.courseTitle, "Anchor Security Bootcamp");
    assert.equal(secondProof.proof.courseUrl, "/courses/anchor-security-bootcamp");
    assert.equal(secondProof.proof.rubricVersion, "anchor-security-v1");
  }

  // 3. UUID-only mapping entries (missing policyAddress) are ignored, and another policy reusing the same cohortId UUID is rejected
  const uuidOnlyMappings = buildApprovedCohortMappings(
    { ...config, cohortAddress: "" },
    JSON.stringify([
      {
        cohortId: unmappedCohort.cohortId,
        courseId: "33333333-4444-4555-8666-777777777777",
        courseTitle: "Should Never Match By UUID Alone",
        courseUrl: "/courses/invalid-uuid-only",
      },
    ]),
  );
  assert.equal(uuidOnlyMappings.length, 0);

  const rejectedUuidOnly = await resolvePassProof({
    rawId: unmappedPass.address,
    chainReader,
    decisionReader: null,
    config,
    approvedCohorts: uuidOnlyMappings,
  });
  assert.equal(rejectedUuidOnly.status, "NOT_FOUND");

  // Another operator's policy reusing the exact same cohortId UUID as an approved mapping MUST still be rejected
  const spoofedSameUuidPolicy = Keypair.generate().publicKey.toBase58();
  const spoofedSameUuidCohort = {
    ...secondCohort,
    cohortAddress: spoofedSameUuidPolicy,
    cohortId: secondCohortId,
  };
  chainReader.policyMeta.set(spoofedSameUuidPolicy, {
    cohortId: secondCohortId,
    rubricVersion: secondCohort.rubricVersion,
  });
  const spoofedSameUuidPass: OnChainCommitment = {
    ...createActiveCommitment(spoofedSameUuidCohort, wallet.address),
    state: "SETTLED",
    outcome: "PASS",
    funds: { refund: spoofedSameUuidCohort.principal, slash: BigInt(0) },
    finalizedAt: spoofedSameUuidCohort.courseDeadlineAt + 10,
    settledAt: spoofedSameUuidCohort.courseDeadlineAt + 20,
  };
  chainReader.commitments.set(spoofedSameUuidPass.address, spoofedSameUuidPass);

  const rejectedSameUuid = await resolvePassProof({
    rawId: spoofedSameUuidPass.address,
    chainReader,
    decisionReader: null,
    config,
    approvedCohorts: mappings,
  });
  assert.equal(rejectedSameUuid.status, "NOT_FOUND");
});

test("Pass proof rejects all non-PASS outcomes and never trusts stale DB rows over on-chain state", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const chainReader = new FakePassProofChainReader();
  const decisionReader = new MemoryPassProofDecisionReader();
  chainReader.policyMeta.set(cohort.cohortAddress, {
    cohortId: cohort.cohortId,
    rubricVersion: cohort.rubricVersion,
  });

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

test("SolanaPassProofChainReader enforces program owner, official PDAs, exact commitment instruction matching, and Outcome::Pass", async () => {
  const program = new Program<LockIn>(lockInIdl as LockIn, {
    connection: new Connection("https://api.devnet.solana.com", "confirmed"),
  });
  const programId = program.programId;
  const foreignProgramId = Keypair.generate().publicKey;
  const operator = Keypair.generate().publicKey;
  const verifier = Keypair.generate().publicKey;
  const reviewer = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const cohortIdUuid = "d36650cf-1497-4f5a-8b15-2fc7d28db6e4";
  const cohortIdBytes = [...uuidToBytes16(cohortIdUuid)];
  const policyV1Pda = derivePolicyPda(programId, operator, cohortIdUuid);
  const [policyV2Pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_v2"), operator.toBuffer(), Buffer.from(cohortIdBytes)],
    programId,
  );
  const [selfPacedPolicyPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_sp_v2"), operator.toBuffer(), Buffer.from(cohortIdBytes)],
    programId,
  );
  const [hybridPolicyPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_hybrid_v2"), operator.toBuffer(), Buffer.from(cohortIdBytes)],
    programId,
  );
  const [openCoursePolicyPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_open_v2"), operator.toBuffer(), Buffer.from(cohortIdBytes)],
    programId,
  );
  const [bonusPoolPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("bonus_pool"), policyV2Pda.toBuffer()],
    programId,
  );

  const learnerA = Keypair.generate().publicKey;
  const learnerB = Keypair.generate().publicKey;
  const commitmentA = deriveCommitmentPda(programId, policyV2Pda, learnerA);
  const commitmentB = deriveCommitmentPda(programId, policyV2Pda, learnerB);
  const spoofedNonPdaAddress = Keypair.generate().publicKey;

  const commitmentData = await program.coder.accounts.encode("commitment", {
    policy: policyV2Pda,
    learner: learnerA,
    principal: new BN("20000000"),
    state: { settled: {} },
    outcome: { pass: {} },
    funds: { refund: new BN("20000000"), slash: new BN("0") },
    lockedAt: new BN(1_798_765_200),
    cutoffAt: new BN(1_799_971_200),
    reviewDueAt: new BN(1_800_144_000),
    finalizedAt: new BN(1_799_974_800),
    settledAt: new BN(1_799_975_000),
    withdrawnAt: null,
    appealClosesAt: null,
    appealReviewDueAt: null,
  });

  const policyV1Data = await program.coder.accounts.encode("cohortPolicy", {
    operator,
    mint,
    tokenProgram: Keypair.generate().publicKey,
    config: {
      cohortId: cohortIdBytes,
      principal: new BN("20000000"),
      slashBps: 5000,
      slashDestination: Keypair.generate().publicKey,
      enrollmentOpensAt: new BN(1_798_761_600),
      enrollmentClosesAt: new BN(1_798_848_000),
      courseDeadlineAt: new BN(1_799_971_200),
      reviewSeconds: new BN(172_800),
      appealSeconds: new BN(259_200),
      appealReviewSeconds: new BN(259_200),
      enrollmentCap: 30,
      rubricVersion: "solana-foundations-v1",
      verifier,
      appealReviewer: reviewer,
    },
  });

  const policyV2Data = await program.coder.accounts.encode("cohortPolicyV2", {
    operator,
    mint,
    tokenProgram: Keypair.generate().publicKey,
    maxSlashBps: 5000,
    config: {
      cohortId: cohortIdBytes,
      principal: new BN("20000000"),
      slashBps: 5000,
      enrollmentOpensAt: new BN(1_798_761_600),
      enrollmentClosesAt: new BN(1_798_848_000),
      courseDeadlineAt: new BN(1_799_971_200),
      reviewSeconds: new BN(172_800),
      appealSeconds: new BN(259_200),
      appealReviewSeconds: new BN(259_200),
      enrollmentCap: 30,
      rubricVersion: "solana-foundations-v2",
      verifier,
      appealReviewer: reviewer,
      reserve: Keypair.generate().publicKey,
      feeDestination: null,
      protocolFeeBps: 0,
      bonusCapBps: 2000,
      poolFinalizeDeadlineAt: new BN(1_800_748_800),
      claimDurationSeconds: new BN(604_800),
    },
  });

  const fakeAccounts = new Map<string, AccountInfo<Buffer>>([
    [
      commitmentA.toBase58(),
      { data: commitmentData, executable: false, lamports: 1, owner: programId },
    ],
    [
      spoofedNonPdaAddress.toBase58(),
      { data: commitmentData, executable: false, lamports: 1, owner: programId },
    ],
    [
      policyV1Pda.toBase58(),
      { data: policyV1Data, executable: false, lamports: 1, owner: programId },
    ],
    [
      policyV2Pda.toBase58(),
      { data: policyV2Data, executable: false, lamports: 1, owner: programId },
    ],
    [
      selfPacedPolicyPda.toBase58(),
      { data: policyV2Data, executable: false, lamports: 1, owner: programId },
    ],
    [
      hybridPolicyPda.toBase58(),
      { data: policyV2Data, executable: false, lamports: 1, owner: programId },
    ],
    [
      openCoursePolicyPda.toBase58(),
      { data: policyV2Data, executable: false, lamports: 1, owner: programId },
    ],
  ]);

  const makeMockTx = (instructions: TransactionInstruction[]): VersionedTransactionResponse => {
    const message = MessageV0.compile({
      payerKey: reviewer,
      instructions,
      recentBlockhash: Keypair.generate().publicKey.toBase58(),
    });
    return {
      slot: 1,
      transaction: { message, signatures: [] },
      meta: {
        err: null,
        fee: 5000,
        preBalances: [],
        postBalances: [],
        loadedAddresses: { writable: [], readonly: [] },
      },
      blockTime: 1_799_974_800,
      version: 0,
    };
  };

  // Tx 1 (wrong match traps): record_pass for Commitment B + resolve_appeal(Fail) & (Cancelled) for Commitment A
  const ixPassForOtherCommitment = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: verifier, isSigner: true, isWritable: false },
      { pubkey: policyV2Pda, isSigner: false, isWritable: false },
      { pubkey: commitmentB, isSigner: false, isWritable: true },
      { pubkey: bonusPoolPda, isSigner: false, isWritable: true },
    ],
    data: program.coder.instruction.encode("recordPassV2", {
      submissionReceivedAt: new BN(1_799_970_000),
    }),
  });
  const ixAppealFailForA = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: reviewer, isSigner: true, isWritable: false },
      { pubkey: policyV2Pda, isSigner: false, isWritable: false },
      { pubkey: commitmentA, isSigner: false, isWritable: true },
      { pubkey: bonusPoolPda, isSigner: false, isWritable: true },
    ],
    data: program.coder.instruction.encode("resolveAppealV2", {
      outcome: { fail: {} },
    }),
  });
  const ixAppealCancelledForA = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: reviewer, isSigner: true, isWritable: false },
      { pubkey: policyV2Pda, isSigner: false, isWritable: false },
      { pubkey: commitmentA, isSigner: false, isWritable: true },
      { pubkey: bonusPoolPda, isSigner: false, isWritable: true },
    ],
    data: program.coder.instruction.encode("resolveAppealV2", {
      outcome: { cancelled: {} },
    }),
  });
  // Tx 2 (true match): record_pass for Commitment B AND resolve_appeal_v2(Pass) for Commitment A in same tx
  const ixAppealPassForA = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: reviewer, isSigner: true, isWritable: false },
      { pubkey: policyV2Pda, isSigner: false, isWritable: false },
      { pubkey: commitmentA, isSigner: false, isWritable: true },
      { pubkey: bonusPoolPda, isSigner: false, isWritable: true },
    ],
    data: program.coder.instruction.encode("resolveAppealV2", {
      outcome: { pass: {} },
    }),
  });

  const sigTrap = "5TrapSigWrongCommitmentAndFailAppeal1111111111111111111111111111111111111";
  const sigRealAppealPass = "5RealAppealPassForCommitmentA2222222222222222222222222222222222222222222";
  const sigList = [
    { signature: sigTrap, slot: 2, err: null, memo: null, blockTime: 1_799_974_900 },
    { signature: sigRealAppealPass, slot: 1, err: null, memo: null, blockTime: 1_799_974_800 },
  ];
  const txMap = new Map<string, VersionedTransactionResponse>([
    [sigTrap, makeMockTx([ixPassForOtherCommitment, ixAppealFailForA, ixAppealCancelledForA])],
    [sigRealAppealPass, makeMockTx([ixPassForOtherCommitment, ixAppealPassForA])],
  ]);

  const fakeConnection: PassProofConnectionLike = {
    getAccountInfo: async (pubkey: PublicKey) => fakeAccounts.get(pubkey.toBase58()) ?? null,
    getSignaturesForAddress: async () => sigList,
    getTransaction: async (sig: string) => txMap.get(sig) ?? null,
  } as unknown as PassProofConnectionLike;

  const reader = new SolanaPassProofChainReader(
    "https://api.devnet.solana.com",
    programId.toBase58(),
    fakeConnection,
  );

  // 1. Valid Commitment PDA owned by Lock-In program succeeds
  const validCommitment = await reader.getCommitmentByAddress(commitmentA.toBase58());
  assert(validCommitment);
  assert.equal(validCommitment.outcome, "PASS");
  assert.equal(validCommitment.learner, learnerA.toBase58());

  // 2. Non-PDA address with valid Commitment bytes and valid owner MUST be rejected
  assert.equal(await reader.getCommitmentByAddress(spoofedNonPdaAddress.toBase58()), null);

  // 3. Commitment at valid PDA address owned by a foreign/spoofed program MUST be rejected
  fakeAccounts.set(commitmentA.toBase58(), {
    data: commitmentData,
    executable: false,
    lamports: 1,
    owner: foreignProgramId,
  });
  assert.equal(await reader.getCommitmentByAddress(commitmentA.toBase58()), null);

  // 4. Policy v1 & v2 owned by Lock-In decode properly; spoofed owner is rejected
  const metaV1 = await reader.getPolicyMeta(policyV1Pda.toBase58());
  assert.deepEqual(metaV1, { cohortId: cohortIdUuid, rubricVersion: "solana-foundations-v1" });
  const metaV2 = await reader.getPolicyMeta(policyV2Pda.toBase58());
  assert.deepEqual(metaV2, { cohortId: cohortIdUuid, rubricVersion: "solana-foundations-v2" });
  assert.deepEqual(await reader.getPolicyMeta(selfPacedPolicyPda.toBase58()), metaV2);
  assert.deepEqual(await reader.getPolicyMeta(hybridPolicyPda.toBase58()), metaV2);
  assert.deepEqual(await reader.getPolicyMeta(openCoursePolicyPda.toBase58()), metaV2);
  fakeAccounts.set(policyV1Pda.toBase58(), {
    data: policyV1Data,
    executable: false,
    lamports: 1,
    owner: foreignProgramId,
  });
  assert.equal(await reader.getPolicyMeta(policyV1Pda.toBase58()), null);

  // 5. Fallback tx search skips other-commitment record_pass and Fail/Cancelled appeals,
  //    and picks the exact resolve_appeal_v2(Pass) instruction for Commitment A.
  const foundTx = await reader.findPassDecisionTransaction(commitmentA.toBase58());
  assert.deepEqual(foundTx, { signature: sigRealAppealPass, source: "APPEAL_OVERTURNED" });
});

test("Pass proof handles missing IDs, invalid formats, RPC outages, and mock previews cleanly", async () => {
  const { config } = createTestCohortAndConfig();
  const chainReader = new FakePassProofChainReader();
  const decisionReader = new MemoryPassProofDecisionReader();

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

  chainReader.failRpc = true;
  const outage = await resolvePassProof({
    rawId: Keypair.generate().publicKey.toBase58(),
    chainReader,
    decisionReader,
    config,
  });
  assert.equal(outage.status, "UNAVAILABLE");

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
