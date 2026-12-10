import { type IdlAccounts, Program, utils } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  unpackAccount,
} from "@solana/spl-token";
import { Connection, PublicKey, SYSVAR_CLOCK_PUBKEY } from "@solana/web3.js";
import lockInIdl from "../../../../contracts/anchor/lock_in.json";
import type { LockIn } from "../../../../contracts/anchor/lock_in";
import { bytes16ToUuid, uuidToBytes16 } from "./crypto";

export class ChainUnavailableError extends Error {
  constructor(message = "Devnet state is temporarily unavailable.", cause?: unknown) {
    super(message, { cause });
    this.name = "ChainUnavailableError";
  }
}

export type OnChainCommitmentState =
  | "ACTIVE"
  | "PROVISIONAL_FAIL"
  | "APPEALED"
  | "FINAL"
  | "SETTLED";

export type OnChainOutcome = "PASS" | "FAIL" | "CANCELLED";

export type PolicyVersion = "v1" | "v2";

export type OnChainBonusPoolStatus = "OPEN" | "FINALIZED" | "CLOSED";

export interface OnChainBonusPool {
  address: string;
  vaultAddress: string;
  policy: string;
  status: OnChainBonusPoolStatus;
  settledCount: number;
  passingStakeTotal: bigint;
  slashRecorded: bigint;
  feeAmount: bigint;
  bonusBudget: bigint;
  bonusPaid: bigint;
  snapshotAt: number | null;
  claimDeadlineAt: number | null;
}

export interface OnChainBonusClaim {
  address: string;
  pool: string;
  commitment: string;
  amount: bigint;
  claimedAt: number;
}

export interface OnChainCohortV2Meta {
  maxSlashBps: number;
  reserve: string;
  feeDestination: string | null;
  protocolFeeBps: number;
  bonusCapBps: number;
  poolFinalizeDeadlineAt: number;
  claimDurationSeconds: number;
  bonusPool: OnChainBonusPool;
}

export interface OnChainCohortState {
  programId: string;
  cohortAddress: string;
  cohortId: string;
  operator: string;
  testMint: string;
  tokenProgram: string;
  principal: bigint;
  slashBps: number;
  slashDestination: string;
  enrollmentOpensAt: number;
  enrollmentClosesAt: number;
  courseDeadlineAt: number;
  reviewSeconds: number;
  appealSeconds: number;
  appealReviewSeconds: number;
  enrollmentCap: number;
  rubricVersion: string;
  verifier: string;
  appealReviewer: string;
  enrolledCount: number;
  enrollmentPaused: boolean;
  policyVersion?: PolicyVersion;
  v2?: OnChainCohortV2Meta;
  selfPaced?: {
    courseDurationSeconds: number;
    extensionSeconds: number;
  };
  openCourse?: {
    bonus: bigint;
    canReserveBonus: boolean;
  };
  hybrid?: {
    price: bigint;
    cashback: bigint;
    creator: string;
    sponsor: string;
  };
}

export interface OnChainCommitment {
  address: string;
  policyAddress: string;
  learner: string;
  principal: bigint;
  state: OnChainCommitmentState;
  outcome: OnChainOutcome | null;
  funds: { refund: bigint; slash: bigint } | null;
  lockedAt: number;
  cutoffAt: number;
  reviewDueAt: number;
  finalizedAt: number | null;
  settledAt: number | null;
  withdrawnAt: number | null;
  appealClosesAt: number | null;
  appealReviewDueAt: number | null;
}

export interface ChainClient {
  getCohort(cohortAddress: string): Promise<OnChainCohortState | null>;
  getPermitAndCommitment(
    cohortAddress: string,
    wallet: string,
    skipPermit?: boolean,
  ): Promise<{ hasPermit: boolean; commitment: OnChainCommitment | null }>;
  getBonusClaim?(
    cohortAddress: string,
    commitmentAddress: string,
  ): Promise<OnChainBonusClaim | null>;
  getCommitmentExtension?(commitmentAddress: string): Promise<{ usedAt: number } | null>;
  getHybridReceipt?(commitmentAddress: string): Promise<{ settledAt: number | null } | null>;
  getFixedRewardReceipt?(
    commitmentAddress: string,
  ): Promise<{ amount: bigint; settledAt: number | null } | null>;
  getChainUnixTime(useClockSysvar?: boolean): Promise<number>;
}

export function deriveProtocolConfigPda(programId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("protocol_config")], programId);
  return pda;
}

export function derivePolicyPda(
  programId: PublicKey,
  operator: PublicKey,
  cohortIdUuid: string,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort"), operator.toBuffer(), Buffer.from(uuidToBytes16(cohortIdUuid))],
    programId,
  );
  return pda;
}

export function derivePolicyV2Pda(
  programId: PublicKey,
  operator: PublicKey,
  cohortIdUuid: string,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_v2"), operator.toBuffer(), Buffer.from(uuidToBytes16(cohortIdUuid))],
    programId,
  );
  return pda;
}

export function deriveSelfPacedPolicyV2Pda(
  programId: PublicKey,
  operator: PublicKey,
  cohortIdUuid: string,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_sp_v2"), operator.toBuffer(), Buffer.from(uuidToBytes16(cohortIdUuid))],
    programId,
  );
  return pda;
}

export function deriveOpenCoursePolicyV2Pda(
  programId: PublicKey,
  operator: PublicKey,
  cohortIdUuid: string,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_open_v2"), operator.toBuffer(), Buffer.from(uuidToBytes16(cohortIdUuid))],
    programId,
  );
  return pda;
}

export function deriveHybridPolicyV2Pda(
  programId: PublicKey,
  operator: PublicKey,
  cohortIdUuid: string,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("cohort_hybrid_v2"), operator.toBuffer(), Buffer.from(uuidToBytes16(cohortIdUuid))],
    programId,
  );
  return pda;
}

export function deriveHybridOfferPda(programId: PublicKey, policy: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("hybrid_offer"), policy.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveHybridReceiptPda(programId: PublicKey, commitment: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("hybrid_receipt"), commitment.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveHybridPurchaseVaultPda(programId: PublicKey, offer: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("hybrid_purchase_vault"), offer.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveHybridCashbackVaultPda(programId: PublicKey, offer: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("hybrid_cashback_vault"), offer.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveSelfPacedSchedulePda(programId: PublicKey, policy: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("self_paced_schedule"), policy.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveCommitmentExtensionPda(
  programId: PublicKey,
  commitment: PublicKey,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("commitment_extension"), commitment.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveBonusPoolPda(programId: PublicKey, policy: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("bonus_pool"), policy.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveFixedRewardPoolPda(programId: PublicKey, policy: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("fixed_reward_pool"), policy.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveFixedRewardReceiptPda(
  programId: PublicKey,
  commitment: PublicKey,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("fixed_reward_receipt"), commitment.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveBonusClaimPda(
  programId: PublicKey,
  bonusPool: PublicKey,
  commitment: PublicKey,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("bonus_claim"), bonusPool.toBuffer(), commitment.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveEnrollmentPda(programId: PublicKey, policy: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("enrollment"), policy.toBuffer()],
    programId,
  );
  return pda;
}

export function derivePermitPda(
  programId: PublicKey,
  policy: PublicKey,
  learner: PublicKey,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("permit"), policy.toBuffer(), learner.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveCommitmentPda(
  programId: PublicKey,
  policy: PublicKey,
  learner: PublicKey,
): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("commitment"), policy.toBuffer(), learner.toBuffer()],
    programId,
  );
  return pda;
}

export function deriveVaultPda(programId: PublicKey, commitment: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), commitment.toBuffer()],
    programId,
  );
  return pda;
}

function bnToBigInt(value: { toString(): string }): bigint {
  return BigInt(value.toString());
}

function bnToNumber(value: { toNumber(): number }): number {
  return value.toNumber();
}

function mapAnchorState(raw: Record<string, unknown>): OnChainCommitmentState {
  if ("active" in raw) return "ACTIVE";
  if ("provisionalFail" in raw) return "PROVISIONAL_FAIL";
  if ("appealed" in raw) return "APPEALED";
  if ("final" in raw) return "FINAL";
  if ("settled" in raw) return "SETTLED";
  throw new Error(`Unknown Anchor CommitmentState variant: ${JSON.stringify(raw)}`);
}

function mapAnchorOutcome(raw: Record<string, unknown> | null): OnChainOutcome | null {
  if (!raw) return null;
  if ("pass" in raw) return "PASS";
  if ("fail" in raw) return "FAIL";
  if ("cancelled" in raw) return "CANCELLED";
  throw new Error(`Unknown Anchor Outcome variant: ${JSON.stringify(raw)}`);
}

function mapAnchorBonusPoolStatus(raw: Record<string, unknown>): OnChainBonusPoolStatus {
  if ("open" in raw) return "OPEN";
  if ("finalized" in raw) return "FINALIZED";
  if ("closed" in raw) return "CLOSED";
  throw new Error(`Unknown Anchor BonusPoolStatus variant: ${JSON.stringify(raw)}`);
}

function getAccountDiscriminator(accountName: string): Buffer {
  const entry = lockInIdl.accounts.find((item) => item.name === accountName);
  if (!entry) {
    throw new Error(`Account "${accountName}" not found in contracts/anchor/lock_in.json`);
  }
  return Buffer.from(entry.discriminator);
}

const COHORT_POLICY_V1_DISC = getAccountDiscriminator("CohortPolicy");
const COHORT_POLICY_V2_DISC = getAccountDiscriminator("CohortPolicyV2");
const COMMITMENT_DISC = getAccountDiscriminator("Commitment");

export class SolanaChainClient implements ChainClient {
  private readonly connection: Connection;
  private readonly program: Program<LockIn>;
  private readonly programId: PublicKey;

  constructor(rpcUrl: string, programIdOverride?: string) {
    this.connection = new Connection(rpcUrl, "confirmed");
    const idl = programIdOverride
      ? ({ ...lockInIdl, address: programIdOverride } as LockIn)
      : (lockInIdl as LockIn);
    this.program = new Program<LockIn>(idl, { connection: this.connection });
    this.programId = this.program.programId;
  }

  async getCohort(cohortAddress: string): Promise<OnChainCohortState | null> {
    let policyPubkey: PublicKey;
    try {
      policyPubkey = new PublicKey(cohortAddress);
    } catch {
      return null;
    }

    const enrollmentPubkey = deriveEnrollmentPda(this.programId, policyPubkey);

    try {
      const [policyInfo, enrollmentInfo] = await Promise.all([
        this.connection.getAccountInfo(policyPubkey, "confirmed"),
        this.connection.getAccountInfo(enrollmentPubkey, "confirmed"),
      ]);

      if (!policyInfo || !enrollmentInfo?.data.length || policyInfo.data.length < 8) {
        return null;
      }
      if (!enrollmentInfo.owner.equals(this.programId)) {
        throw new ChainUnavailableError("Cohort enrollment has an invalid owner.");
      }
      const enrollment = this.program.coder.accounts.decode(
        "cohortEnrollment",
        enrollmentInfo.data,
      ) as IdlAccounts<LockIn>["cohortEnrollment"];

      const discriminator = policyInfo.data.subarray(0, 8);

      if (discriminator.equals(COHORT_POLICY_V1_DISC)) {
        const policy = this.program.coder.accounts.decode(
          "cohortPolicy",
          policyInfo.data,
        ) as IdlAccounts<LockIn>["cohortPolicy"];
        const cfg = policy.config;
        return {
          programId: this.programId.toBase58(),
          cohortAddress: policyPubkey.toBase58(),
          cohortId: bytes16ToUuid(cfg.cohortId),
          operator: policy.operator.toBase58(),
          testMint: policy.mint.toBase58(),
          tokenProgram: policy.tokenProgram.toBase58(),
          principal: bnToBigInt(cfg.principal),
          slashBps: cfg.slashBps,
          slashDestination: cfg.slashDestination.toBase58(),
          enrollmentOpensAt: bnToNumber(cfg.enrollmentOpensAt),
          enrollmentClosesAt: bnToNumber(cfg.enrollmentClosesAt),
          courseDeadlineAt: bnToNumber(cfg.courseDeadlineAt),
          reviewSeconds: bnToNumber(cfg.reviewSeconds),
          appealSeconds: bnToNumber(cfg.appealSeconds),
          appealReviewSeconds: bnToNumber(cfg.appealReviewSeconds),
          enrollmentCap: cfg.enrollmentCap,
          rubricVersion: cfg.rubricVersion,
          verifier: cfg.verifier.toBase58(),
          appealReviewer: cfg.appealReviewer.toBase58(),
          enrolledCount: enrollment.count,
          enrollmentPaused: enrollment.paused,
          policyVersion: "v1",
        };
      }

      if (discriminator.equals(COHORT_POLICY_V2_DISC)) {
        const policy = this.program.coder.accounts.decode(
          "cohortPolicyV2",
          policyInfo.data,
        ) as IdlAccounts<LockIn>["cohortPolicyV2"];
        const cfg = policy.config;
        const cohortId = bytes16ToUuid(cfg.cohortId);
        const isSelfPaced = deriveSelfPacedPolicyV2Pda(
          this.programId,
          policy.operator,
          cohortId,
        ).equals(policyPubkey);
        const isHybrid = deriveHybridPolicyV2Pda(this.programId, policy.operator, cohortId).equals(
          policyPubkey,
        );
        const isOpenCourse = deriveOpenCoursePolicyV2Pda(
          this.programId,
          policy.operator,
          cohortId,
        ).equals(policyPubkey);
        if (
          !isOpenCourse &&
          !isSelfPaced &&
          !isHybrid &&
          !derivePolicyV2Pda(this.programId, policy.operator, cohortId).equals(policyPubkey)
        ) {
          return null;
        }
        if (!policyInfo.owner.equals(this.programId)) {
          throw new ChainUnavailableError("V2 cohort policy has an invalid owner.");
        }
        const bonusPoolPubkey = deriveBonusPoolPda(this.programId, policyPubkey);
        const bonusVaultPubkey = getAssociatedTokenAddressSync(
          policy.mint,
          bonusPoolPubkey,
          true,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );
        const principal = bnToBigInt(cfg.principal);
        const [poolInfo, selfPaced, hybrid, openCourse] = await Promise.all([
          this.connection.getAccountInfo(bonusPoolPubkey, "confirmed"),
          isSelfPaced || isOpenCourse ? this.getSelfPacedSchedule(policyPubkey) : undefined,
          isHybrid ? this.getHybridOffer(policyPubkey) : undefined,
          isOpenCourse
            ? this.getOpenCourseReward(
                policyPubkey,
                bonusPoolPubkey,
                bonusVaultPubkey,
                policy.mint,
                principal,
              )
            : undefined,
        ]);
        if (!poolInfo?.data.length) return null;
        if (!poolInfo.owner.equals(this.programId)) {
          throw new ChainUnavailableError("Cohort bonus pool has an invalid owner.");
        }
        const rawPool = this.program.coder.accounts.decode(
          "cohortBonusPool",
          poolInfo.data,
        ) as IdlAccounts<LockIn>["cohortBonusPool"];
        if (!rawPool.policy.equals(policyPubkey)) {
          throw new ChainUnavailableError("Cohort bonus pool does not match the policy.");
        }
        const poolStatus = mapAnchorBonusPoolStatus(rawPool.status as Record<string, unknown>);
        const rawSnapshotAt = bnToNumber(rawPool.snapshotAt);
        const rawClaimDeadlineAt = bnToNumber(rawPool.claimDeadlineAt);

        return {
          programId: this.programId.toBase58(),
          cohortAddress: policyPubkey.toBase58(),
          cohortId,
          operator: policy.operator.toBase58(),
          testMint: policy.mint.toBase58(),
          tokenProgram: policy.tokenProgram.toBase58(),
          principal,
          slashBps: cfg.slashBps,
          slashDestination: bonusPoolPubkey.toBase58(),
          enrollmentOpensAt: bnToNumber(cfg.enrollmentOpensAt),
          enrollmentClosesAt: bnToNumber(cfg.enrollmentClosesAt),
          courseDeadlineAt: bnToNumber(cfg.courseDeadlineAt),
          reviewSeconds: bnToNumber(cfg.reviewSeconds),
          appealSeconds: bnToNumber(cfg.appealSeconds),
          appealReviewSeconds: bnToNumber(cfg.appealReviewSeconds),
          enrollmentCap: cfg.enrollmentCap,
          rubricVersion: cfg.rubricVersion,
          verifier: cfg.verifier.toBase58(),
          appealReviewer: cfg.appealReviewer.toBase58(),
          enrolledCount: enrollment.count,
          enrollmentPaused: enrollment.paused,
          policyVersion: "v2",
          ...(selfPaced ? { selfPaced } : {}),
          ...(openCourse ? { openCourse } : {}),
          ...(hybrid ? { hybrid } : {}),
          v2: {
            maxSlashBps: policy.maxSlashBps,
            reserve: cfg.reserve.toBase58(),
            feeDestination: cfg.feeDestination ? cfg.feeDestination.toBase58() : null,
            protocolFeeBps: cfg.protocolFeeBps,
            bonusCapBps: cfg.bonusCapBps,
            poolFinalizeDeadlineAt: bnToNumber(cfg.poolFinalizeDeadlineAt),
            claimDurationSeconds: bnToNumber(cfg.claimDurationSeconds),
            bonusPool: {
              address: bonusPoolPubkey.toBase58(),
              vaultAddress: bonusVaultPubkey.toBase58(),
              policy: rawPool.policy.toBase58(),
              status: poolStatus,
              settledCount: rawPool.settledCount,
              passingStakeTotal: bnToBigInt(rawPool.passingStakeTotal),
              slashRecorded: bnToBigInt(rawPool.slashRecorded),
              feeAmount: bnToBigInt(rawPool.feeAmount),
              bonusBudget: bnToBigInt(rawPool.bonusBudget),
              bonusPaid: bnToBigInt(rawPool.bonusPaid),
              snapshotAt: poolStatus === "OPEN" ? null : rawSnapshotAt,
              claimDeadlineAt: poolStatus === "OPEN" ? null : rawClaimDeadlineAt,
            },
          },
        };
      }

      return null;
    } catch (error) {
      throw new ChainUnavailableError("Failed to fetch cohort policy from Solana RPC.", error);
    }
  }

  private async getOpenCourseReward(
    policy: PublicKey,
    bonusPool: PublicKey,
    bonusVault: PublicKey,
    mint: PublicKey,
    principal: bigint,
  ): Promise<NonNullable<OnChainCohortState["openCourse"]>> {
    const rewardPoolAddress = deriveFixedRewardPoolPda(this.programId, policy);
    const [rewardPoolInfo, vaultInfo] = await this.connection.getMultipleAccountsInfo(
      [rewardPoolAddress, bonusVault],
      "confirmed",
    );
    if (!rewardPoolInfo?.owner.equals(this.programId)) {
      throw new ChainUnavailableError("Fixed reward pool is unavailable.");
    }
    const rewardPool = this.program.coder.accounts.decode(
      "fixedRewardPool",
      rewardPoolInfo.data,
    ) as IdlAccounts<LockIn>["fixedRewardPool"];
    if (!rewardPool.policy.equals(policy)) {
      throw new ChainUnavailableError("Fixed reward pool does not match the cohort policy.");
    }
    const vault = unpackAccount(bonusVault, vaultInfo ?? null, TOKEN_PROGRAM_ID);
    if (!vault.owner.equals(bonusPool) || !vault.mint.equals(mint) || !vault.isInitialized) {
      throw new ChainUnavailableError("Fixed reward vault does not match the cohort policy.");
    }
    const bonus = principal / BigInt(10);
    return {
      bonus,
      canReserveBonus: !vault.isFrozen && vault.amount >= bnToBigInt(rewardPool.reserved) + bonus,
    };
  }

  async getFixedRewardReceipt(
    commitmentAddress: string,
  ): Promise<{ amount: bigint; settledAt: number | null } | null> {
    try {
      const commitment = new PublicKey(commitmentAddress);
      const receiptAddress = deriveFixedRewardReceiptPda(this.programId, commitment);
      const info = await this.connection.getAccountInfo(receiptAddress, "confirmed");
      if (!info) return null;
      if (!info.owner.equals(this.programId)) {
        throw new ChainUnavailableError("Fixed reward receipt has an invalid owner.");
      }
      const receipt = this.program.coder.accounts.decode("fixedRewardReceipt", info.data) as IdlAccounts<LockIn>["fixedRewardReceipt"];
      if (!receipt.commitment.equals(commitment)) {
        throw new ChainUnavailableError("Fixed reward receipt does not match the commitment.");
      }
      return {
        amount: bnToBigInt(receipt.amount),
        settledAt: receipt.settledAt === null ? null : bnToNumber(receipt.settledAt),
      };
    } catch (error) {
      throw new ChainUnavailableError("Failed to fetch fixed reward receipt from Solana RPC.", error);
    }
  }

  private async getHybridOffer(
    policyPubkey: PublicKey,
  ): Promise<NonNullable<OnChainCohortState["hybrid"]>> {
    const offerPubkey = deriveHybridOfferPda(this.programId, policyPubkey);
    const info = await this.connection.getAccountInfo(offerPubkey, "confirmed");
    if (!info?.owner.equals(this.programId)) {
      throw new ChainUnavailableError("Hybrid offer is unavailable.");
    }
    const offer = this.program.coder.accounts.decode("hybridOffer", info.data) as IdlAccounts<LockIn>["hybridOffer"];
    if (!offer.policy.equals(policyPubkey)) {
      throw new ChainUnavailableError("Hybrid offer does not match the cohort policy.");
    }
    return {
      price: bnToBigInt(offer.price),
      cashback: bnToBigInt(offer.cashback),
      creator: offer.creator.toBase58(),
      sponsor: offer.sponsor.toBase58(),
    };
  }

  async getHybridReceipt(commitmentAddress: string): Promise<{ settledAt: number | null } | null> {
    try {
      const commitmentPubkey = new PublicKey(commitmentAddress);
      const receiptPubkey = deriveHybridReceiptPda(this.programId, commitmentPubkey);
      const info = await this.connection.getAccountInfo(receiptPubkey, "confirmed");
      if (!info) return null;
      if (!info.owner.equals(this.programId)) {
        throw new ChainUnavailableError("Hybrid receipt has an invalid owner.");
      }
      const receipt = this.program.coder.accounts.decode("hybridReceipt", info.data) as IdlAccounts<LockIn>["hybridReceipt"];
      if (!receipt.commitment.equals(commitmentPubkey)) {
        throw new ChainUnavailableError("Hybrid receipt does not match the commitment.");
      }
      return { settledAt: receipt.settledAt === null ? null : bnToNumber(receipt.settledAt) };
    } catch (error) {
      throw new ChainUnavailableError("Failed to fetch hybrid receipt from Solana RPC.", error);
    }
  }

  private async getSelfPacedSchedule(
    policyPubkey: PublicKey,
  ): Promise<NonNullable<OnChainCohortState["selfPaced"]>> {
    const schedulePubkey = deriveSelfPacedSchedulePda(this.programId, policyPubkey);
    const info = await this.connection.getAccountInfo(schedulePubkey, "confirmed");
    if (!info?.owner.equals(this.programId)) {
      throw new ChainUnavailableError("Self-paced schedule is unavailable.");
    }
    const schedule = this.program.coder.accounts.decode("selfPacedSchedule", info.data) as IdlAccounts<LockIn>["selfPacedSchedule"];
    const courseDurationSeconds = bnToNumber(schedule.courseDurationSeconds);
    const extensionSeconds = bnToNumber(schedule.extensionSeconds);
    if (!schedule.policy.equals(policyPubkey) || courseDurationSeconds <= 0 || extensionSeconds <= 0) {
      throw new ChainUnavailableError("Self-paced schedule does not match the cohort policy.");
    }
    return { courseDurationSeconds, extensionSeconds };
  }

  async getCommitmentExtension(commitmentAddress: string): Promise<{ usedAt: number } | null> {
    try {
      const commitmentPubkey = new PublicKey(commitmentAddress);
      const receiptPubkey = deriveCommitmentExtensionPda(this.programId, commitmentPubkey);
      const info = await this.connection.getAccountInfo(receiptPubkey, "confirmed");
      if (!info) return null;
      if (!info.owner.equals(this.programId)) {
        throw new ChainUnavailableError("Commitment extension receipt has an invalid owner.");
      }
      const receipt = this.program.coder.accounts.decode("commitmentExtension", info.data) as IdlAccounts<LockIn>["commitmentExtension"];
      if (!receipt.commitment.equals(commitmentPubkey)) {
        throw new ChainUnavailableError("Extension receipt does not match the commitment.");
      }
      return { usedAt: bnToNumber(receipt.usedAt) };
    } catch (error) {
      throw new ChainUnavailableError("Failed to fetch commitment extension from Solana RPC.", error);
    }
  }

  async getBonusClaim(
    cohortAddress: string,
    commitmentAddress: string,
  ): Promise<OnChainBonusClaim | null> {
    const policyPubkey = new PublicKey(cohortAddress);
    const commitmentPubkey = new PublicKey(commitmentAddress);
    const bonusPoolPubkey = deriveBonusPoolPda(this.programId, policyPubkey);
    const bonusClaimPubkey = deriveBonusClaimPda(
      this.programId,
      bonusPoolPubkey,
      commitmentPubkey,
    );

    try {
      const rawClaim = await this.program.account.bonusClaim.fetchNullable(
        bonusClaimPubkey,
        "confirmed",
      );
      if (!rawClaim) return null;
      return {
        address: bonusClaimPubkey.toBase58(),
        pool: rawClaim.pool.toBase58(),
        commitment: rawClaim.commitment.toBase58(),
        amount: bnToBigInt(rawClaim.amount),
        claimedAt: bnToNumber(rawClaim.claimedAt),
      };
    } catch (error) {
      throw new ChainUnavailableError("Failed to fetch bonus claim from Solana RPC.", error);
    }
  }

  async getPermitAndCommitment(
    cohortAddress: string,
    wallet: string,
    skipPermit = false,
  ): Promise<{ hasPermit: boolean; commitment: OnChainCommitment | null }> {
    const policyPubkey = new PublicKey(cohortAddress);
    const learnerPubkey = new PublicKey(wallet);
    const permitPubkey = derivePermitPda(this.programId, policyPubkey, learnerPubkey);
    const commitmentPubkey = deriveCommitmentPda(this.programId, policyPubkey, learnerPubkey);

    try {
      const [permit, info] = await Promise.all([
        skipPermit
          ? null
          : this.program.account.enrollmentPermit.fetchNullable(permitPubkey, "confirmed"),
        this.connection.getAccountInfo(commitmentPubkey, "confirmed"),
      ]);

      if (!info?.data.length) {
        return { hasPermit: Boolean(permit), commitment: null };
      }
      if (!info.owner.equals(this.programId)) {
        throw new ChainUnavailableError("Learner commitment has an invalid owner.");
      }
      const rawCommitment = this.program.coder.accounts.decode("commitment", info.data) as IdlAccounts<LockIn>["commitment"];
      if (!rawCommitment.policy.equals(policyPubkey) || !rawCommitment.learner.equals(learnerPubkey)) {
        throw new ChainUnavailableError("Learner commitment does not match the policy or wallet.");
      }

      return {
        hasPermit: Boolean(permit),
        commitment: {
          address: commitmentPubkey.toBase58(),
          policyAddress: rawCommitment.policy.toBase58(),
          learner: rawCommitment.learner.toBase58(),
          principal: bnToBigInt(rawCommitment.principal),
          state: mapAnchorState(rawCommitment.state as Record<string, unknown>),
          outcome: mapAnchorOutcome(rawCommitment.outcome as Record<string, unknown> | null),
          funds: rawCommitment.funds
            ? {
                refund: bnToBigInt(rawCommitment.funds.refund),
                slash: bnToBigInt(rawCommitment.funds.slash),
              }
            : null,
          lockedAt: bnToNumber(rawCommitment.lockedAt),
          cutoffAt: bnToNumber(rawCommitment.cutoffAt),
          reviewDueAt: bnToNumber(rawCommitment.reviewDueAt),
          finalizedAt: rawCommitment.finalizedAt ? bnToNumber(rawCommitment.finalizedAt) : null,
          settledAt: rawCommitment.settledAt ? bnToNumber(rawCommitment.settledAt) : null,
          withdrawnAt: rawCommitment.withdrawnAt ? bnToNumber(rawCommitment.withdrawnAt) : null,
          appealClosesAt: rawCommitment.appealClosesAt
            ? bnToNumber(rawCommitment.appealClosesAt)
            : null,
          appealReviewDueAt: rawCommitment.appealReviewDueAt
            ? bnToNumber(rawCommitment.appealReviewDueAt)
            : null,
        },
      };
    } catch (error) {
      throw new ChainUnavailableError(
        "Failed to fetch learner commitment state from Solana RPC.",
        error,
      );
    }
  }

  async listOpenCourseLearnerWallets(policyAddress: string): Promise<string[]> {
    try {
      const policy = new PublicKey(policyAddress);
      const accounts = await this.connection.getProgramAccounts(this.programId, {
        commitment: "confirmed",
        filters: [
          { memcmp: { offset: 0, bytes: utils.bytes.bs58.encode(COMMITMENT_DISC) } },
          { memcmp: { offset: COMMITMENT_DISC.length, bytes: policy.toBase58() } },
        ],
      });
      const learners = new Set<string>();
      for (const { pubkey, account } of accounts) {
        if (
          !account.owner.equals(this.programId) ||
          !account.data.subarray(0, COMMITMENT_DISC.length).equals(COMMITMENT_DISC)
        ) {
          continue;
        }
        const raw = this.program.coder.accounts.decode("commitment", account.data) as IdlAccounts<LockIn>["commitment"];
        if (
          raw.policy.equals(policy) &&
          deriveCommitmentPda(this.programId, policy, raw.learner).equals(pubkey)
        ) {
          learners.add(raw.learner.toBase58());
        }
      }
      return [...learners];
    } catch (error) {
      throw new ChainUnavailableError("Failed to list open-course learners from Solana RPC.", error);
    }
  }

  async getChainUnixTime(useClockSysvar = false): Promise<number> {
    try {
      if (useClockSysvar) {
        const clock = await this.connection.getAccountInfo(SYSVAR_CLOCK_PUBKEY, "confirmed");
        // unix_timestamp follows four 64-bit fields in the Solana Clock account.
        if (!clock || clock.data.length < 40) {
          throw new ChainUnavailableError("Solana Clock account is unavailable.");
        }
        const timestamp = Number(clock.data.readBigInt64LE(32));
        if (!Number.isSafeInteger(timestamp)) {
          throw new ChainUnavailableError("Solana Clock timestamp is invalid.");
        }
        return timestamp;
      }
      const slot = await this.connection.getSlot("confirmed");
      const blockTime = await this.connection.getBlockTime(slot);
      if (typeof blockTime === "number" && Number.isFinite(blockTime)) {
        return blockTime;
      }
      return Math.floor(Date.now() / 1000);
    } catch (error) {
      throw new ChainUnavailableError("Failed to read Solana clock time.", error);
    }
  }
}

const globalForSolana = globalThis as unknown as {
  lockInChainClient?: SolanaChainClient;
  lockInChainKey?: string;
};

export function getSolanaChainClient(rpcUrl: string, programId?: string): SolanaChainClient {
  const key = `${rpcUrl}|${programId ?? ""}`;
  if (!globalForSolana.lockInChainClient || globalForSolana.lockInChainKey !== key) {
    globalForSolana.lockInChainClient = new SolanaChainClient(rpcUrl, programId);
    globalForSolana.lockInChainKey = key;
  }
  return globalForSolana.lockInChainClient;
}
