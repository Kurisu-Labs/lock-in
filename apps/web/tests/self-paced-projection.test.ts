import assert from "node:assert/strict";
import test from "node:test";
import { BN, Program } from "@anchor-lang/core";
import {
  AccountLayout,
  AccountState,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  type AccountInfo,
  Connection,
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
  SystemProgram,
} from "@solana/web3.js";
import type { LockIn } from "../../../contracts/anchor/lock_in";
import lockInIdl from "../../../contracts/anchor/lock_in.json";
import { canClaimLateReviewRefund } from "../lib/policy";
import { getMyCommitmentProjection } from "../lib/server/commitment-service";
import { getPublishedCourse } from "../lib/server/course-service";
import { toRfc3339Seconds, uuidToBytes16 } from "../lib/server/crypto";
import {
  ChainUnavailableError,
  SolanaChainClient,
  deriveBonusPoolPda,
  deriveCommitmentExtensionPda,
  deriveCommitmentPda,
  deriveEnrollmentPda,
  deriveFixedRewardPoolPda,
  deriveFixedRewardReceiptPda,
  deriveHybridOfferPda,
  deriveHybridPolicyV2Pda,
  deriveHybridReceiptPda,
  deriveOpenCoursePolicyV2Pda,
  derivePolicyV2Pda,
  deriveSelfPacedPolicyV2Pda,
  deriveSelfPacedSchedulePda,
} from "../lib/server/solana";
import {
  FakeChainClient,
  MemoryPrivateLearningReader,
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestV2CohortAndConfig,
  createTestWallet,
} from "./helpers";

const schedule = { courseDurationSeconds: 1_209_600, extensionSeconds: 86_400 };

test("Solana reads canonical v2 policy accounts and their configured schedule or offer", async (t) => {
  const { cohort, config } = createTestV2CohortAndConfig();
  assert(cohort.v2);
  const connection = new Connection(config.rpcUrl);
  const program = new Program<LockIn>(lockInIdl as LockIn, { connection });
  const programId = program.programId;
  const operator = new PublicKey(cohort.operator);
  const fixedPolicy = derivePolicyV2Pda(programId, operator, cohort.cohortId);
  const selfPacedPolicy = deriveSelfPacedPolicyV2Pda(programId, operator, cohort.cohortId);
  const hybridPolicy = deriveHybridPolicyV2Pda(programId, operator, cohort.cohortId);
  const openCoursePolicy = deriveOpenCoursePolicyV2Pda(programId, operator, cohort.cohortId);
  const scheduleAddress = deriveSelfPacedSchedulePda(programId, selfPacedPolicy);
  const accounts = new Map<string, AccountInfo<Buffer>>();
  const accountInfo = (data: Buffer, owner = programId) => ({
    data,
    owner,
    executable: false,
    lamports: 1,
  });

  const policy = await program.coder.accounts.encode("cohortPolicyV2", {
    operator,
    mint: new PublicKey(cohort.testMint),
    tokenProgram: new PublicKey(cohort.tokenProgram),
    maxSlashBps: cohort.v2.maxSlashBps,
    config: {
      cohortId: [...uuidToBytes16(cohort.cohortId)],
      principal: new BN(cohort.principal.toString()),
      slashBps: cohort.slashBps,
      enrollmentOpensAt: new BN(cohort.enrollmentOpensAt),
      enrollmentClosesAt: new BN(cohort.enrollmentClosesAt),
      courseDeadlineAt: new BN(
        cohort.enrollmentClosesAt + schedule.courseDurationSeconds + schedule.extensionSeconds,
      ),
      reviewSeconds: new BN(cohort.reviewSeconds),
      appealSeconds: new BN(cohort.appealSeconds),
      appealReviewSeconds: new BN(cohort.appealReviewSeconds),
      enrollmentCap: cohort.enrollmentCap,
      rubricVersion: cohort.rubricVersion,
      verifier: new PublicKey(cohort.verifier),
      appealReviewer: new PublicKey(cohort.appealReviewer),
      reserve: new PublicKey(cohort.v2.reserve),
      feeDestination: null,
      protocolFeeBps: 0,
      bonusCapBps: 2000,
      poolFinalizeDeadlineAt: new BN(cohort.v2.poolFinalizeDeadlineAt),
      claimDurationSeconds: new BN(cohort.v2.claimDurationSeconds),
    },
  });
  const enrollment = await program.coder.accounts.encode("cohortEnrollment", {
    count: cohort.enrolledCount,
    paused: false,
  });
  for (const address of [fixedPolicy, selfPacedPolicy, hybridPolicy, openCoursePolicy]) {
    const pool = await program.coder.accounts.encode("cohortBonusPool", {
      policy: address,
      status: { open: {} },
      settledCount: 0,
      passingStakeTotal: new BN(0),
      slashRecorded: new BN(0),
      feeAmount: new BN(0),
      bonusBudget: new BN(0),
      bonusPaid: new BN(0),
      snapshotAt: new BN(0),
      claimDeadlineAt: new BN(0),
    });
    accounts.set(address.toBase58(), accountInfo(policy));
    accounts.set(deriveEnrollmentPda(programId, address).toBase58(), accountInfo(enrollment));
    accounts.set(deriveBonusPoolPda(programId, address).toBase58(), accountInfo(pool));
  }

  const read = t.mock.method(
    Connection.prototype,
    "getAccountInfoAndContext",
    async (address: PublicKey) => ({
      context: { slot: 1 },
      value: accounts.get(address.toBase58()) ?? null,
    }),
  );
  const chain = new SolanaChainClient(config.rpcUrl);
  const fixed = await chain.getCohort(fixedPolicy.toBase58());
  assert(fixed);
  assert.equal(fixed.selfPaced, undefined);
  assert.equal(fixed.hybrid, undefined);
  assert.equal(read.mock.callCount(), 3);

  const publishedConfig = { ...config, cohortAddress: selfPacedPolicy.toBase58() };
  assert.equal((await getPublishedCourse(chain, publishedConfig)).status, 503);
  const scheduleFields = {
    courseDurationSeconds: new BN(schedule.courseDurationSeconds),
    extensionSeconds: new BN(schedule.extensionSeconds),
  };
  const scheduleData = await program.coder.accounts.encode("selfPacedSchedule", {
    ...scheduleFields,
    policy: selfPacedPolicy,
  });
  accounts.set(scheduleAddress.toBase58(), accountInfo(scheduleData, SystemProgram.programId));
  assert.equal((await getPublishedCourse(chain, publishedConfig)).status, 503);
  const unrelatedSchedule = await program.coder.accounts.encode("selfPacedSchedule", {
    ...scheduleFields,
    policy: fixedPolicy,
  });
  accounts.set(scheduleAddress.toBase58(), accountInfo(unrelatedSchedule));
  assert.equal((await getPublishedCourse(chain, publishedConfig)).status, 503);
  accounts.set(scheduleAddress.toBase58(), accountInfo(scheduleData));
  const published = await getPublishedCourse(chain, publishedConfig);
  assert(published.ok);
  assertMatchesOpenApiSchema("Course", published.data);
  assert.deepEqual(published.data.cohort.selfPaced, schedule);
  assert.equal(published.data.cohort.bonusPool?.status, "OPEN");

  const hybridConfig = { ...config, cohortAddress: hybridPolicy.toBase58() };
  const offerAddress = deriveHybridOfferPda(programId, hybridPolicy).toBase58();
  assert.equal((await getPublishedCourse(chain, hybridConfig)).status, 503);
  const offerFields = {
    creator: operator,
    sponsor: new PublicKey(cohort.v2.reserve),
    price: new BN(15_000_000),
    cashback: new BN(5_000_000),
    unusedCashbackReclaimed: false,
  };
  const offer = await program.coder.accounts.encode("hybridOffer", {
    ...offerFields,
    policy: hybridPolicy,
  });
  accounts.set(offerAddress, accountInfo(offer, SystemProgram.programId));
  assert.equal((await getPublishedCourse(chain, hybridConfig)).status, 503);
  const unrelatedOffer = await program.coder.accounts.encode("hybridOffer", {
    ...offerFields,
    policy: fixedPolicy,
  });
  accounts.set(offerAddress, accountInfo(unrelatedOffer));
  assert.equal((await getPublishedCourse(chain, hybridConfig)).status, 503);
  accounts.set(offerAddress, accountInfo(offer));
  accounts.set(hybridConfig.cohortAddress, accountInfo(policy, SystemProgram.programId));
  assert.equal((await getPublishedCourse(chain, hybridConfig)).status, 503);
  accounts.set(hybridConfig.cohortAddress, accountInfo(policy));
  const publishedHybrid = await getPublishedCourse(chain, hybridConfig);
  assert(publishedHybrid.ok);
  assertMatchesOpenApiSchema("Course", publishedHybrid.data);
  assert.deepEqual(publishedHybrid.data.cohort.hybrid, {
    price: "15000000",
    cashback: "5000000",
    creator: offerFields.creator.toBase58(),
    sponsor: offerFields.sponsor.toBase58(),
  });
  assert.deepEqual(publishedHybrid.data.cohort.openingPreview, published.data.cohort.openingPreview);
  assert.equal(publishedHybrid.data.cohort.selfPaced, undefined);

  const openConfig = { ...config, cohortAddress: openCoursePolicy.toBase58() };
  const openScheduleAddress = deriveSelfPacedSchedulePda(programId, openCoursePolicy);
  const rewardPoolAddress = deriveFixedRewardPoolPda(programId, openCoursePolicy);
  const bonusPoolAddress = deriveBonusPoolPda(programId, openCoursePolicy);
  const mint = new PublicKey(cohort.testMint);
  const bonusVaultAddress = getAssociatedTokenAddressSync(mint, bonusPoolAddress, true);
  const encodeRewardPool = (policy: PublicKey) =>
    program.coder.accounts.encode("fixedRewardPool", { policy, reserved: new BN(2_000_000) });
  accounts.set(openScheduleAddress.toBase58(), accountInfo(await program.coder.accounts.encode(
    "selfPacedSchedule",
    { ...scheduleFields, policy: openCoursePolicy },
  )));
  const openRewardPool = await encodeRewardPool(openCoursePolicy);
  let bonusVaultAmount = BigInt(4_000_000);
  const writeBonusVault = (owner = bonusPoolAddress) => {
    const data = Buffer.alloc(AccountLayout.span);
    AccountLayout.encode({
      mint,
      owner,
      amount: bonusVaultAmount,
      delegateOption: 0,
      delegate: PublicKey.default,
      state: AccountState.Initialized,
      isNativeOption: 0,
      isNative: BigInt(0),
      delegatedAmount: BigInt(0),
      closeAuthorityOption: 0,
      closeAuthority: PublicKey.default,
    }, data);
    accounts.set(bonusVaultAddress.toBase58(), accountInfo(data, TOKEN_PROGRAM_ID));
  };
  t.mock.method(Connection.prototype, "getMultipleAccountsInfo", async (addresses: PublicKey[]) =>
    addresses.map((address) => accounts.get(address.toBase58()) ?? null),
  );
  writeBonusVault();
  assert.equal((await getPublishedCourse(chain, openConfig)).status, 503);
  accounts.set(rewardPoolAddress.toBase58(), accountInfo(openRewardPool, SystemProgram.programId));
  assert.equal((await getPublishedCourse(chain, openConfig)).status, 503);
  accounts.set(rewardPoolAddress.toBase58(), accountInfo(await encodeRewardPool(fixedPolicy)));
  assert.equal((await getPublishedCourse(chain, openConfig)).status, 503);
  accounts.set(rewardPoolAddress.toBase58(), accountInfo(openRewardPool));
  writeBonusVault(operator);
  assert.equal((await getPublishedCourse(chain, openConfig)).status, 503);
  writeBonusVault();
  const open = await getPublishedCourse(chain, openConfig);
  assert(open.ok);
  assertMatchesOpenApiSchema("Course", open.data);
  assert.deepEqual(open.data.cohort.selfPaced, schedule);
  assert.equal(open.data.cohort.bonusPool, undefined);
  assert.deepEqual(open.data.cohort.openCourse, { bonus: "2000000", canReserveBonus: true });
  bonusVaultAmount -= BigInt(1);
  writeBonusVault();
  assert.equal((await chain.getCohort(openConfig.cohortAddress))?.openCourse?.canReserveBonus, false);

  const learner = createTestWallet();
  const commitment = new PublicKey(createActiveCommitment(cohort, learner.address).address);
  const receiptAddress = deriveCommitmentExtensionPda(programId, commitment);
  assert.equal(await chain.getCommitmentExtension(commitment.toBase58()), null);
  const usedAt = cohort.enrollmentClosesAt + 3600;
  const receipt = await program.coder.accounts.encode("commitmentExtension", {
    commitment,
    usedAt: new BN(usedAt),
  });
  accounts.set(receiptAddress.toBase58(), accountInfo(receipt, SystemProgram.programId));
  await assert.rejects(chain.getCommitmentExtension(commitment.toBase58()), ChainUnavailableError);
  accounts.set(receiptAddress.toBase58(), accountInfo(receipt));
  assert.deepEqual(await chain.getCommitmentExtension(commitment.toBase58()), { usedAt });

  const hybridReceiptAddress = deriveHybridReceiptPda(programId, commitment).toBase58();
  assert.equal(await chain.getHybridReceipt(commitment.toBase58()), null);
  const pendingReceipt = await program.coder.accounts.encode("hybridReceipt", {
    commitment,
    settledAt: null,
  });
  accounts.set(hybridReceiptAddress, accountInfo(pendingReceipt, SystemProgram.programId));
  await assert.rejects(chain.getHybridReceipt(commitment.toBase58()), ChainUnavailableError);
  const unrelatedReceipt = await program.coder.accounts.encode("hybridReceipt", {
    commitment: learner.publicKey,
    settledAt: null,
  });
  accounts.set(hybridReceiptAddress, accountInfo(unrelatedReceipt));
  await assert.rejects(chain.getHybridReceipt(commitment.toBase58()), ChainUnavailableError);
  accounts.set(hybridReceiptAddress, accountInfo(pendingReceipt));
  assert.deepEqual(await chain.getHybridReceipt(commitment.toBase58()), { settledAt: null });
  const settledReceipt = await program.coder.accounts.encode("hybridReceipt", {
    commitment,
    settledAt: new BN(usedAt),
  });
  accounts.set(hybridReceiptAddress, accountInfo(settledReceipt));
  assert.deepEqual(await chain.getHybridReceipt(commitment.toBase58()), { settledAt: usedAt });

  const openCommitment = deriveCommitmentPda(programId, openCoursePolicy, learner.publicKey);
  const rewardReceiptAddress = deriveFixedRewardReceiptPda(programId, openCommitment).toBase58();
  const encodeReceipt = (address: PublicKey, settledAt: BN | null = null) =>
    program.coder.accounts.encode("fixedRewardReceipt", {
      commitment: address,
      amount: new BN(2_000_000),
      settledAt,
    });
  assert.equal(await chain.getFixedRewardReceipt(openCommitment.toBase58()), null);
  const rewardReceipt = await encodeReceipt(openCommitment);
  accounts.set(rewardReceiptAddress, accountInfo(rewardReceipt, SystemProgram.programId));
  await assert.rejects(chain.getFixedRewardReceipt(openCommitment.toBase58()), ChainUnavailableError);
  accounts.set(rewardReceiptAddress, accountInfo(await encodeReceipt(commitment)));
  await assert.rejects(chain.getFixedRewardReceipt(openCommitment.toBase58()), ChainUnavailableError);
  accounts.set(rewardReceiptAddress, accountInfo(rewardReceipt));
  assert.deepEqual(await chain.getFixedRewardReceipt(openCommitment.toBase58()), {
    amount: BigInt(2_000_000), settledAt: null,
  });
  accounts.set(rewardReceiptAddress, accountInfo(await encodeReceipt(openCommitment, new BN(usedAt))));
  assert.deepEqual(await chain.getFixedRewardReceipt(openCommitment.toBase58()), {
    amount: BigInt(2_000_000), settledAt: usedAt,
  });

  const commitmentFixture = await program.coder.accounts.encode("commitment", {
    policy: openCoursePolicy,
    learner: learner.publicKey,
    principal: new BN(20_000_000),
    state: { active: {} },
    outcome: null,
    funds: null,
    lockedAt: new BN(usedAt),
    cutoffAt: new BN(usedAt + schedule.courseDurationSeconds),
    reviewDueAt: new BN(usedAt + schedule.courseDurationSeconds + cohort.reviewSeconds),
    finalizedAt: null,
    settledAt: null,
    withdrawnAt: null,
    appealClosesAt: null,
    appealReviewDueAt: null,
  });
  const validAccount = { pubkey: openCommitment, account: accountInfo(commitmentFixture) };
  const scan = t.mock.method(Connection.prototype, "getProgramAccounts", async () => [
    { pubkey: fixedPolicy, account: accountInfo(commitmentFixture) },
    { pubkey: openCommitment, account: accountInfo(commitmentFixture, SystemProgram.programId) },
    { pubkey: openCommitment, account: accountInfo(policy) },
    validAccount,
    validAccount,
  ]);
  assert.deepEqual(await chain.listOpenCourseLearnerWallets(openConfig.cohortAddress), [learner.address]);
  assert.deepEqual(scan.mock.calls[0]?.arguments[1], {
    commitment: "confirmed",
    filters: [
      { memcmp: { offset: 0, bytes: "BH3K9zK5cJr" } },
      { memcmp: { offset: 8, bytes: openCoursePolicy.toBase58() } },
    ],
  });

  await assert.rejects(chain.getChainUnixTime(true), ChainUnavailableError);
  const clockData = Buffer.alloc(40);
  clockData.writeBigInt64LE(BigInt(usedAt), 32);
  accounts.set(SYSVAR_CLOCK_PUBKEY.toBase58(), accountInfo(clockData));
  assert.equal(await chain.getChainUnixTime(true), usedAt);
});

test("self-paced commitment projection uses the effective cutoff and the extension receipt", async (t) => {
  const { cohort, config } = createTestV2CohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const cutoffAt = active.lockedAt + schedule.courseDurationSeconds;
  const commitment = { ...active, cutoffAt, reviewDueAt: cutoffAt + cohort.reviewSeconds };
  const learning = new MemoryPrivateLearningReader();

  let receipt: { usedAt: number } | null = null;
  class SelfPacedChainClient extends FakeChainClient {
    async getCommitmentExtension(_address: string) {
      return receipt;
    }
  }
  const chain = new SelfPacedChainClient(cohort, cutoffAt - 1);
  chain.commitments.set(wallet.address, commitment);
  const readReceipt = t.mock.method(chain, "getCommitmentExtension");

  const project = async () => {
    const result = await getMyCommitmentProjection(chain, learning, wallet.address, config);
    assert(result.ok);
    assertMatchesOpenApiSchema("MyCommitment", result.data);
    assert(result.data.commitment);
    return result.data.commitment;
  };

  assert.equal((await project()).extension, undefined);
  assert.equal(readReceipt.mock.callCount(), 0);

  cohort.selfPaced = schedule;
  assert.deepEqual((await project()).extension, { canExtend: true, usedAt: null });
  assert.equal(readReceipt.mock.calls[0]?.arguments[0], commitment.address);

  chain.nowUnix = cutoffAt;
  assert.deepEqual((await project()).extension, { canExtend: false, usedAt: null });

  chain.nowUnix = cutoffAt - 1;
  chain.commitments.set(wallet.address, { ...commitment, withdrawnAt: cutoffAt - 2 });
  assert.deepEqual((await project()).extension, { canExtend: false, usedAt: null });

  chain.commitments.set(wallet.address, {
    ...commitment,
    state: "FINAL",
    outcome: "PASS",
    finalizedAt: cutoffAt - 1,
    funds: { refund: cohort.principal, slash: BigInt(0) },
  });
  assert.deepEqual((await project()).extension, { canExtend: false, usedAt: null });

  const extendedCutoff = cutoffAt + schedule.extensionSeconds;
  chain.commitments.set(wallet.address, {
    ...commitment,
    cutoffAt: extendedCutoff,
    reviewDueAt: extendedCutoff + cohort.reviewSeconds,
  });
  chain.nowUnix = cutoffAt;
  receipt = { usedAt: cutoffAt - 1 };
  const extended = await project();
  assert.deepEqual(extended.extension, { canExtend: false, usedAt: toRfc3339Seconds(cutoffAt - 1) });
  assert.equal(extended.cutoffAt, toRfc3339Seconds(extendedCutoff));
  assert.equal(extended.reviewDueAt, toRfc3339Seconds(extendedCutoff + cohort.reviewSeconds));
  assert.equal(extended.submissionStatus.canSubmit, true);

  readReceipt.mock.mockImplementation(async () => {
    throw new ChainUnavailableError();
  });
  assert.equal((await getMyCommitmentProjection(chain, learning, wallet.address, config)).status, 503);
});

test("open courses enroll without permits and track fixed rewards independently of stake", async (t) => {
  const { cohort, config } = createTestV2CohortAndConfig();
  const wallet = createTestWallet();
  const learning = new MemoryPrivateLearningReader();
  cohort.selfPaced = schedule;
  cohort.openCourse = { bonus: BigInt(2_000_000), canReserveBonus: true };
  cohort.enrolledCount = cohort.enrollmentCap;
  assert(cohort.v2);
  cohort.v2.bonusPool.status = "FINALIZED";

  let receipt: { amount: bigint; settledAt: number | null } | null = null;
  class OpenCourseChainClient extends FakeChainClient {
    async getCommitmentExtension() {
      return null;
    }

    async getFixedRewardReceipt() {
      return receipt;
    }
  }
  const chain = new OpenCourseChainClient(cohort, cohort.enrollmentClosesAt + 1);
  const bonusRead = t.mock.method(chain, "getBonusClaim");
  const load = () => getMyCommitmentProjection(chain, learning, wallet.address, config);
  const project = async () => {
    const result = await load();
    assert(result.ok);
    assertMatchesOpenApiSchema("MyCommitment", result.data);
    return result.data;
  };

  assert.deepEqual(await project(), { wallet: wallet.address, canEnroll: true, commitment: null });
  cohort.openCourse.canReserveBonus = false;
  assert.equal((await project()).canEnroll, false);
  cohort.openCourse.canReserveBonus = true;
  cohort.enrollmentPaused = true;
  assert.equal((await project()).canEnroll, false);
  cohort.enrollmentPaused = false;

  const commitment = createActiveCommitment(cohort, wallet.address);
  chain.commitments.set(wallet.address, commitment);
  assert.equal((await load()).status, 503);
  receipt = { amount: BigInt(1), settledAt: null };
  assert.equal((await load()).status, 503);

  receipt = { amount: cohort.openCourse.bonus, settledAt: null };
  const active = await project();
  assert.equal(active.canEnroll, false);
  assert.equal(active.commitment?.bonus, undefined);
  assert.deepEqual(active.commitment?.fixedReward, { amount: "2000000", status: "RESERVED" });

  const finalizedAt = chain.nowUnix + 10;
  const settledAt = finalizedAt + 10;
  const settled = {
    ...commitment,
    finalizedAt,
    settledAt,
    state: "SETTLED" as const,
    funds: { refund: cohort.principal, slash: BigInt(0) },
  };
  chain.commitments.set(wallet.address, { ...settled, outcome: "PASS" });
  assert.deepEqual((await project()).commitment?.fixedReward, {
    amount: "2000000", status: "RESERVED",
  });
  receipt.settledAt = settledAt + 10;
  assert.deepEqual((await project()).commitment?.fixedReward, { amount: "2000000", status: "PAID" });
  for (const outcome of ["FAIL", "CANCELLED"] as const) {
    chain.commitments.set(wallet.address, { ...settled, outcome });
    assert.deepEqual((await project()).commitment?.fixedReward, {
      amount: "2000000", status: "RELEASED",
    });
  }
  assert.equal(bonusRead.mock.callCount(), 0);
});

test("late-review refunds require the current review deadline to have passed", () => {
  const active = {
    state: "ACTIVE" as const,
    reviewDueAt: "2027-01-05T13:00:00Z",
    appealReviewDueAt: null,
  };
  const deadline = Date.parse(active.reviewDueAt);
  assert.equal(canClaimLateReviewRefund(active, null), false);
  assert.equal(canClaimLateReviewRefund(active, deadline - 1), false);
  assert.equal(canClaimLateReviewRefund(active, deadline), true);

  const appealed = { ...active, state: "APPEALED" as const, appealReviewDueAt: "2027-01-05T13:05:00Z" };
  const appealDeadline = Date.parse(appealed.appealReviewDueAt);
  assert.equal(canClaimLateReviewRefund(appealed, deadline), false);
  assert.equal(canClaimLateReviewRefund(appealed, appealDeadline), true);
  assert.equal(canClaimLateReviewRefund({ ...appealed, appealReviewDueAt: null }, appealDeadline), false);
  for (const state of ["PROVISIONAL_FAIL", "FINAL", "SETTLED"] as const) {
    assert.equal(canClaimLateReviewRefund({ ...appealed, state }, appealDeadline), false);
  }
});
