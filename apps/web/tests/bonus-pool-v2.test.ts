import assert from "node:assert/strict";
import test from "node:test";
import { Program } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import type { LockIn } from "../../../contracts/anchor/lock_in";
import lockInIdl from "../../../contracts/anchor/lock_in.json";
import {
  canFinalizeBonusPoolNow,
  computeLearnerBonusAmount,
  computePoolDistribution,
} from "../lib/bonus-pool";
import {
  buildAppealTransaction,
  buildCancelTimedOutTransaction,
  buildClaimBonusTransaction,
  buildFinalizeBonusPoolTransaction,
  buildFinalizeUnappealedFailTransaction,
  buildRequestWithdrawalTransaction,
  buildSettleCommitmentTransaction,
  deriveClientPdas,
} from "../lib/client/escrow";
import { formatUsdcAmount } from "../lib/format";
import { getMyCommitmentProjection } from "../lib/server/commitment-service";
import { getPublishedCourse } from "../lib/server/course-service";
import { buildCloseBonusPoolV2Transaction } from "../lib/server/ops-core";
import { deriveBonusClaimPda, deriveBonusPoolPda } from "../lib/server/solana";
import {
  FakeChainClient,
  MemoryPrivateLearningReader,
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestV2CohortAndConfig,
  createTestWallet,
} from "./helpers";

function idlDiscriminator(name: string): Buffer {
  const ix = lockInIdl.instructions.find((item) => item.name === name);
  assert(ix, `Missing instruction ${name} in IDL`);
  return Buffer.from(ix.discriminator);
}

test("Bonus pool integer math matches on-chain cap, floor rounding, fee, and zero-slash cases", () => {
  // Canonical design case: 2 passing learners (20 each = 40), 1 failed learner (10 slash), 0% fee, 20% cap.
  const dist = computePoolDistribution(BigInt("10000000"), 0);
  assert.equal(dist.feeAmount, BigInt("0"));
  assert.equal(dist.bonusBudget, BigInt("10000000"));
  const perLearner = computeLearnerBonusAmount({
    bonusBudget: dist.bonusBudget,
    passingStakeTotal: BigInt("40000000"),
    principal: BigInt("20000000"),
    bonusCapBps: 2000,
  });
  assert.equal(perLearner, BigInt("4000000"));
  // Reserve gets remaining 10 - (4 + 4) = 2.
  assert.equal(dist.bonusBudget - perLearner * BigInt(2), BigInt("2000000"));

  // Floor rounding with protocol fee: slash=11, fee=10% -> fee=1, budget=10.
  const feeDist = computePoolDistribution(BigInt("11"), 1000);
  assert.equal(feeDist.feeAmount, BigInt("1"));
  assert.equal(feeDist.bonusBudget, BigInt("10"));

  // Zero slash / all pass and zero passing stake never divide by zero.
  assert.equal(
    computeLearnerBonusAmount({
      bonusBudget: BigInt("0"),
      passingStakeTotal: BigInt("40000000"),
      principal: BigInt("20000000"),
      bonusCapBps: 2000,
    }),
    BigInt("0"),
  );
  assert.equal(
    computeLearnerBonusAmount({
      bonusBudget: BigInt("10000000"),
      passingStakeTotal: BigInt("0"),
      principal: BigInt("20000000"),
      bonusCapBps: 2000,
    }),
    BigInt("0"),
  );
});

test("v2 Course & Commitment API projections cover OPEN, CLAIMABLE, CLAIMED, ZERO, EXPIRED, NOT_ELIGIBLE, and v1 compat", async () => {
  const { cohort, config } = createTestV2CohortAndConfig();
  const wallet = createTestWallet();
  const learning = new MemoryPrivateLearningReader();
  const chain = new FakeChainClient(cohort, cohort.courseDeadlineAt + 60);

  // 1. GET /v1/course for v2 cohort exposes policyVersion=v2 and OPEN bonusPool with null snapshot/deadline.
  const openCourseRes = await getPublishedCourse(chain, config);
  assert.equal(openCourseRes.ok, true);
  if (!openCourseRes.ok) return;
  assertMatchesOpenApiSchema("Course", openCourseRes.data);
  assert.equal(openCourseRes.data.cohort.policyVersion, "v2");
  assert.equal(openCourseRes.data.cohort.bonusPool?.status, "OPEN");
  assert.equal(openCourseRes.data.cohort.bonusPool?.snapshotAt, null);
  assert.equal(openCourseRes.data.cohort.bonusPool?.claimDeadlineAt, null);

  // 2. Settled PASS while pool is still OPEN -> principal refund shown, bonus amount is null (pending snapshot).
  const active = createActiveCommitment(cohort, wallet.address);
  const settledPass = {
    ...active,
    state: "SETTLED" as const,
    outcome: "PASS" as const,
    funds: { refund: cohort.principal, slash: BigInt("0") },
    finalizedAt: cohort.courseDeadlineAt + 10,
    settledAt: cohort.courseDeadlineAt + 20,
  };
  chain.commitments.set(wallet.address, settledPass);

  const pendingBonusRes = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(pendingBonusRes.ok, true);
  if (!pendingBonusRes.ok) return;
  assertMatchesOpenApiSchema("MyCommitment", pendingBonusRes.data);
  assert.equal(pendingBonusRes.data.commitment?.funds?.refund, "20000000");
  assert.equal(pendingBonusRes.data.commitment?.bonus?.poolStatus, "OPEN");
  assert.equal(pendingBonusRes.data.commitment?.bonus?.claimStatus, "PENDING_POOL_FINALIZATION");
  assert.equal(pendingBonusRes.data.commitment?.bonus?.claimableAmount, null);
  assert.equal(pendingBonusRes.data.commitment?.bonus?.canClaimNow, false);

  // 3. Finalize pool snapshot -> bonus becomes CLAIMABLE (4.00 Test USDC) separately from 20.00 refund.
  const snapshotAt = cohort.courseDeadlineAt + 500;
  const claimDeadlineAt = snapshotAt + 604_800;
  assert(cohort.v2);
  cohort.v2.bonusPool = {
    ...cohort.v2.bonusPool,
    status: "FINALIZED",
    settledCount: 3,
    bonusBudget: BigInt("10000000"),
    snapshotAt,
    claimDeadlineAt,
  };
  chain.nowUnix = snapshotAt + 60;

  const claimableRes = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(claimableRes.ok, true);
  if (!claimableRes.ok) return;
  assertMatchesOpenApiSchema("MyCommitment", claimableRes.data);
  assert.equal(claimableRes.data.commitment?.funds?.refund, "20000000");
  assert.equal(claimableRes.data.commitment?.bonus?.claimStatus, "CLAIMABLE");
  assert.equal(claimableRes.data.commitment?.bonus?.claimableAmount, "4000000");
  assert.equal(claimableRes.data.commitment?.bonus?.claimedAmount, null);
  assert.equal(claimableRes.data.commitment?.bonus?.canClaimNow, true);

  // 4. Confirmed BonusClaim PDA on-chain -> CLAIMED with exact confirmed amount and timestamp.
  const poolPda = deriveBonusPoolPda(
    new PublicKey(cohort.programId),
    new PublicKey(cohort.cohortAddress),
  );
  const claimPda = deriveBonusClaimPda(
    new PublicKey(cohort.programId),
    poolPda,
    new PublicKey(settledPass.address),
  );
  chain.bonusClaims.set(settledPass.address, {
    address: claimPda.toBase58(),
    pool: poolPda.toBase58(),
    commitment: settledPass.address,
    amount: BigInt("4000000"),
    claimedAt: snapshotAt + 120,
  });

  const claimedRes = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(claimedRes.ok, true);
  if (!claimedRes.ok) return;
  assertMatchesOpenApiSchema("MyCommitment", claimedRes.data);
  assert.equal(claimedRes.data.commitment?.bonus?.claimStatus, "CLAIMED");
  assert.equal(claimedRes.data.commitment?.bonus?.claimedAmount, "4000000");
  assert.equal(claimedRes.data.commitment?.bonus?.claimAddress, claimPda.toBase58());
  assert.equal(claimedRes.data.commitment?.bonus?.canClaimNow, false);

  // 5. Unclaimed past claimDeadlineAt -> EXPIRED.
  chain.bonusClaims.delete(settledPass.address);
  chain.nowUnix = claimDeadlineAt;
  const expiredRes = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(expiredRes.ok, true);
  if (!expiredRes.ok) return;
  assertMatchesOpenApiSchema("MyCommitment", expiredRes.data);
  assert.equal(expiredRes.data.commitment?.bonus?.claimStatus, "EXPIRED");
  assert.equal(expiredRes.data.commitment?.bonus?.canClaimNow, false);

  // 6. All-pass cohort (zero slash) -> ZERO_BONUS.
  chain.nowUnix = snapshotAt + 60;
  cohort.v2.bonusPool = {
    ...cohort.v2.bonusPool,
    slashRecorded: BigInt("0"),
    bonusBudget: BigInt("0"),
  };
  const zeroBonusRes = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(zeroBonusRes.ok, true);
  if (!zeroBonusRes.ok) return;
  assertMatchesOpenApiSchema("MyCommitment", zeroBonusRes.data);
  assert.equal(zeroBonusRes.data.commitment?.bonus?.claimStatus, "ZERO_BONUS");
  assert.equal(zeroBonusRes.data.commitment?.bonus?.claimableAmount, "0");
  assert.equal(zeroBonusRes.data.commitment?.bonus?.canClaimNow, false);

  // 7. Settled FAIL commitment -> NOT_ELIGIBLE.
  chain.commitments.set(wallet.address, {
    ...settledPass,
    outcome: "FAIL",
    funds: { refund: BigInt("10000000"), slash: BigInt("10000000") },
  });
  const failBonusRes = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(failBonusRes.ok, true);
  if (!failBonusRes.ok) return;
  assertMatchesOpenApiSchema("MyCommitment", failBonusRes.data);
  assert.equal(failBonusRes.data.commitment?.bonus?.eligible, false);
  assert.equal(failBonusRes.data.commitment?.bonus?.claimStatus, "NOT_ELIGIBLE");
  assert.equal(failBonusRes.data.commitment?.bonus?.canClaimNow, false);

  // 8. Legacy v1.1 cohort stays backward-compatible (policyVersion=v1, bonusPool=null, no bonus object).
  const v1 = createTestCohortAndConfig();
  const v1Chain = new FakeChainClient(v1.cohort, v1.cohort.courseDeadlineAt + 60);
  const v1Active = createActiveCommitment(v1.cohort, wallet.address);
  v1Chain.commitments.set(wallet.address, {
    ...v1Active,
    state: "SETTLED",
    outcome: "PASS",
    funds: { refund: v1.cohort.principal, slash: BigInt("0") },
    finalizedAt: v1.cohort.courseDeadlineAt + 10,
    settledAt: v1.cohort.courseDeadlineAt + 20,
  });
  const v1Course = await getPublishedCourse(v1Chain, v1.config);
  assert.equal(v1Course.ok, true);
  if (v1Course.ok) {
    assertMatchesOpenApiSchema("Course", v1Course.data);
    assert.equal(v1Course.data.cohort.policyVersion, "v1");
    assert.equal(v1Course.data.cohort.bonusPool, null);
  }
  const v1Proj = await getMyCommitmentProjection(v1Chain, learning, wallet.address, v1.config);
  assert.equal(v1Proj.ok, true);
  if (v1Proj.ok) {
    assertMatchesOpenApiSchema("MyCommitment", v1Proj.data);
    assert.equal(v1Proj.data.commitment?.bonus, undefined);
  }
});

test("Client transaction builders switch between v1 and v2 discriminators and build valid claim_bonus_v2 accounts", async () => {
  const wallet = createTestWallet();
  const v1Fixture = createTestCohortAndConfig();
  const v1Course = await getPublishedCourse(
    new FakeChainClient(v1Fixture.cohort, v1Fixture.cohort.enrollmentOpensAt + 10),
    v1Fixture.config,
  );
  assert(v1Course.ok);

  const v2Fixture = createTestV2CohortAndConfig();
  const v2Course = await getPublishedCourse(
    new FakeChainClient(v2Fixture.cohort, v2Fixture.cohort.enrollmentOpensAt + 10),
    v2Fixture.config,
  );
  assert(v2Course.ok);

  const v1Cohort = v1Course.data.cohort;
  const v2Cohort = v2Course.data.cohort;

  // v1 uses legacy discriminators and rejects v2-only pool builders.
  assert.deepEqual(
    buildRequestWithdrawalTransaction(v1Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("request_withdrawal"),
  );
  assert.deepEqual(
    buildAppealTransaction(v1Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("appeal"),
  );
  assert.deepEqual(
    buildFinalizeUnappealedFailTransaction(v1Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("finalize_unappealed_fail"),
  );
  assert.deepEqual(
    buildCancelTimedOutTransaction(v1Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("cancel_timed_out"),
  );
  assert.throws(() => buildClaimBonusTransaction(v1Cohort, wallet.address));
  assert.throws(() => buildFinalizeBonusPoolTransaction(v1Cohort, wallet.address));

  // v2 uses _v2 discriminators and canonical bonusPool / bonusVault / bonusClaim PDAs.
  assert.deepEqual(
    buildRequestWithdrawalTransaction(v2Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("request_withdrawal_v2"),
  );
  assert.deepEqual(
    buildAppealTransaction(v2Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("appeal_v2"),
  );
  assert.deepEqual(
    buildFinalizeUnappealedFailTransaction(v2Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("finalize_unappealed_fail_v2"),
  );
  assert.deepEqual(
    buildCancelTimedOutTransaction(v2Cohort, wallet.address).instructions[0].data,
    idlDiscriminator("cancel_timed_out_v2"),
  );

  const v2Pdas = deriveClientPdas(v2Cohort, new PublicKey(wallet.address));
  const settleV2Tx = buildSettleCommitmentTransaction(v2Cohort, wallet.address, BigInt("10000000"));
  // Instruction 0: learner ATA idempotent, Instruction 1: settle_commitment_v2 (9 accounts)
  assert.equal(settleV2Tx.instructions.length, 2);
  const settleIx = settleV2Tx.instructions[1];
  assert.deepEqual(settleIx.data, idlDiscriminator("settle_commitment_v2"));
  assert.equal(settleIx.keys.length, 9);
  assert.equal(settleIx.keys[6].pubkey.toBase58(), v2Pdas.bonusPool.toBase58());
  assert.equal(settleIx.keys[7].pubkey.toBase58(), v2Pdas.bonusVault.toBase58());

  const finalizePoolTx = buildFinalizeBonusPoolTransaction(v2Cohort, wallet.address);
  assert.equal(finalizePoolTx.instructions.length, 1);
  assert.deepEqual(
    finalizePoolTx.instructions[0].data,
    idlDiscriminator("finalize_bonus_pool_v2"),
  );
  assert.equal(finalizePoolTx.instructions[0].keys.length, 3);

  const claimBonusTx = buildClaimBonusTransaction(v2Cohort, wallet.address, wallet.address);
  // Instruction 0: learner ATA idempotent, Instruction 1: claim_bonus_v2 (11 accounts)
  assert.equal(claimBonusTx.instructions.length, 2);
  const claimIx = claimBonusTx.instructions[1];
  assert.deepEqual(claimIx.data, idlDiscriminator("claim_bonus_v2"));
  assert.equal(claimIx.keys.length, 11);
  assert.equal(claimIx.keys[0].pubkey.toBase58(), wallet.address);
  assert.equal(claimIx.keys[0].isSigner, true);
  assert.equal(claimIx.keys[0].isWritable, true);
  assert.equal(claimIx.keys[6].pubkey.toBase58(), v2Pdas.bonusPool.toBase58());
  assert.equal(claimIx.keys[7].pubkey.toBase58(), v2Pdas.bonusVault.toBase58());
  assert.equal(claimIx.keys[8].pubkey.toBase58(), v2Pdas.bonusClaim.toBase58());
  assert.equal(claimIx.keys[10].pubkey.toBase58(), SystemProgram.programId.toBase58());
});

test("Worker-down snapshot finalization, PDA reserve/fee close_bonus_pool_v2, and 0.005 Test USDC precision", async () => {
  // 1. Sub-cent bonus precision (0.005 Test USDC = 5000 base units must not round down to 0.00)
  assert.equal(formatUsdcAmount("5000", 6), "0.005");
  assert.equal(formatUsdcAmount("1", 6), "0.000001");
  assert.equal(formatUsdcAmount("4005000", 6), "4.005");
  assert.equal(formatUsdcAmount("4000000", 6), "4.00");
  assert.equal(formatUsdcAmount("20000000", 6), "20.00");
  assert.equal(formatUsdcAmount("0", 6), "0.00");

  // 2. Worker stopped before snapshot: manual finalize unlocks once enrollment closed + all settled
  const { cohort, config } = createTestV2CohortAndConfig();
  assert(cohort.v2);
  const wallet = createTestWallet();
  const learning = new MemoryPrivateLearningReader();
  const chain = new FakeChainClient(cohort, cohort.enrollmentClosesAt - 10);

  // Before enrollmentClosesAt even with all settled -> false
  cohort.v2.bonusPool.settledCount = cohort.enrolledCount;
  const courseBeforeClose = await getPublishedCourse(chain, config);
  assert(courseBeforeClose.ok);
  assert.equal(
    canFinalizeBonusPoolNow({
      enrollmentClosesAt: courseBeforeClose.data.cohort.enrollmentClosesAt,
      bonusPool: courseBeforeClose.data.cohort.bonusPool,
      nowMs: (cohort.enrollmentClosesAt - 10) * 1000,
    }),
    false,
  );

  // After enrollmentClosesAt with 1 commitment still unsettled -> false
  cohort.v2.bonusPool.settledCount = cohort.enrolledCount - 1;
  const courseUnsettled = await getPublishedCourse(chain, config);
  assert(courseUnsettled.ok);
  assert.equal(
    canFinalizeBonusPoolNow({
      enrollmentClosesAt: courseUnsettled.data.cohort.enrollmentClosesAt,
      bonusPool: courseUnsettled.data.cohort.bonusPool,
      nowMs: (cohort.enrollmentClosesAt + 10) * 1000,
    }),
    false,
  );

  // After enrollmentClosesAt and all settled while pool is still OPEN -> true (learner can finalize!)
  cohort.v2.bonusPool.settledCount = cohort.enrolledCount;
  const courseReady = await getPublishedCourse(chain, config);
  assert(courseReady.ok);
  assert.equal(
    canFinalizeBonusPoolNow({
      enrollmentClosesAt: courseReady.data.cohort.enrollmentClosesAt,
      bonusPool: courseReady.data.cohort.bonusPool,
      nowMs: (cohort.enrollmentClosesAt + 10) * 1000,
    }),
    true,
  );
  const manualFinalizeTx = buildFinalizeBonusPoolTransaction(
    courseReady.data.cohort,
    wallet.address,
  );
  assert.deepEqual(
    manualFinalizeTx.instructions[0].data,
    idlDiscriminator("finalize_bonus_pool_v2"),
  );

  // End-to-end 0.005 Test USDC bonus projection formats accurately (5000 base units -> "0.005")
  const active = createActiveCommitment(cohort, wallet.address);
  chain.commitments.set(wallet.address, {
    ...active,
    state: "SETTLED",
    outcome: "PASS",
    funds: { refund: cohort.principal, slash: BigInt("0") },
    finalizedAt: cohort.courseDeadlineAt + 10,
    settledAt: cohort.courseDeadlineAt + 20,
  });
  const snapshotAt = cohort.enrollmentClosesAt + 100;
  cohort.v2.bonusPool = {
    ...cohort.v2.bonusPool,
    status: "FINALIZED",
    passingStakeTotal: BigInt("40000000"),
    slashRecorded: BigInt("10000"),
    feeAmount: BigInt("0"),
    bonusBudget: BigInt("10000"),
    bonusPaid: BigInt("0"),
    snapshotAt,
    claimDeadlineAt: snapshotAt + 604_800,
  };
  chain.nowUnix = snapshotAt + 10;
  const smallBonusProj = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert(smallBonusProj.ok);
  assert.equal(smallBonusProj.data.commitment?.bonus?.claimStatus, "CLAIMABLE");
  assert.equal(smallBonusProj.data.commitment?.bonus?.claimableAmount, "5000");
  assert.equal(
    formatUsdcAmount(smallBonusProj.data.commitment?.bonus?.claimableAmount ?? "0", 6),
    "0.005",
  );

  // 3. close_bonus_pool_v2 with off-curve PDAs for BOTH reserve and feeDestination
  const programId = new PublicKey(cohort.programId);
  const [reservePda] = PublicKey.findProgramAddressSync(
    [Buffer.from("multisig-reserve-vault")],
    programId,
  );
  const [feePda] = PublicKey.findProgramAddressSync(
    [Buffer.from("multisig-fee-vault")],
    programId,
  );
  assert.equal(PublicKey.isOnCurve(reservePda.toBytes()), false);
  assert.equal(PublicKey.isOnCurve(feePda.toBytes()), false);

  cohort.v2.reserve = reservePda.toBase58();
  cohort.v2.feeDestination = feePda.toBase58();
  cohort.v2.protocolFeeBps = 1000;
  cohort.v2.bonusPool = {
    ...cohort.v2.bonusPool,
    status: "FINALIZED",
    slashRecorded: BigInt("10000000"),
    feeAmount: BigInt("1000000"),
    bonusBudget: BigInt("9000000"),
    bonusPaid: BigInt("4000000"),
  };

  const program = new Program<LockIn>(lockInIdl as LockIn, {
    connection: new Connection("https://api.devnet.solana.com", "confirmed"),
  });
  const payer = Keypair.generate().publicKey;
  const mint = new PublicKey(cohort.testMint);
  const expectedReserveAta = getAssociatedTokenAddressSync(
    mint,
    reservePda,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
  const expectedFeeAta = getAssociatedTokenAddressSync(
    mint,
    feePda,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );

  const closeTx = await buildCloseBonusPoolV2Transaction(program, payer, cohort);
  // 2 idempotent ATA instructions (reserve PDA + fee PDA) + 1 close_bonus_pool_v2 instruction
  assert.equal(closeTx.instructions.length, 3);
  const closeIx = closeTx.instructions[2];
  assert.deepEqual(closeIx.data, idlDiscriminator("close_bonus_pool_v2"));
  assert.equal(closeIx.keys[5].pubkey.toBase58(), expectedReserveAta.toBase58());
  assert.equal(closeIx.keys[6].pubkey.toBase58(), expectedFeeAta.toBase58());
});
