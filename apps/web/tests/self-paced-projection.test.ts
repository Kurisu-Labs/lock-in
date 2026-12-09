import assert from "node:assert/strict";
import test from "node:test";
import { BN, Program } from "@anchor-lang/core";
import {
  type AccountInfo,
  Connection,
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
  SystemProgram,
} from "@solana/web3.js";
import type { LockIn } from "../../../contracts/anchor/lock_in";
import lockInIdl from "../../../contracts/anchor/lock_in.json";
import { getMyCommitmentProjection } from "../lib/server/commitment-service";
import { getPublishedCourse } from "../lib/server/course-service";
import { toRfc3339Seconds, uuidToBytes16 } from "../lib/server/crypto";
import {
  ChainUnavailableError,
  SolanaChainClient,
  deriveBonusPoolPda,
  deriveCommitmentExtensionPda,
  deriveEnrollmentPda,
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

test("Solana reads the clock and only reads a schedule for the self-paced v2 policy", async (t) => {
  const { cohort, config } = createTestV2CohortAndConfig();
  assert(cohort.v2);
  const connection = new Connection(config.rpcUrl);
  const program = new Program<LockIn>(lockInIdl as LockIn, { connection });
  const programId = program.programId;
  const operator = new PublicKey(cohort.operator);
  const fixedPolicy = derivePolicyV2Pda(programId, operator, cohort.cohortId);
  const selfPacedPolicy = deriveSelfPacedPolicyV2Pda(programId, operator, cohort.cohortId);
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
  for (const address of [fixedPolicy, selfPacedPolicy]) {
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
