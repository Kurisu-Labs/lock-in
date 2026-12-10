import { readFile } from "node:fs/promises";
import { setTimeout as sleepMs } from "node:timers/promises";
import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import lockInIdl from "../../../../contracts/anchor/lock_in.json";
import type { LockIn } from "../../../../contracts/anchor/lock_in";
import {
  buildFixedRewardSettlementTransaction,
  buildHybridPaymentSettlementTransaction,
} from "../client/escrow";
import {
  type OnChainCohortState,
  type OnChainCommitment,
  deriveBonusClaimPda,
  deriveBonusPoolPda,
  deriveCommitmentPda,
  deriveEnrollmentPda,
  deriveHybridCashbackVaultPda,
  deriveHybridOfferPda,
  deriveVaultPda,
} from "./solana";

export type ReminderType =
  | "CUTOFF_72H"
  | "CUTOFF_24H"
  | "REVIEW_SLA_24H"
  | "REVIEW_SLA_36H"
  | "PROVISIONAL_FAIL_NOTICE"
  | "APPEAL_SLA_48H";

export interface DueReminder {
  type: ReminderType;
  audience: "learner" | "ops";
  message: string;
}

export async function loadKeypairFromEnv(envVarName: string): Promise<Keypair> {
  const raw = process.env[envVarName]?.trim();
  if (!raw) {
    throw new Error(`Missing required environment variable ${envVarName}.`);
  }

  let jsonText = raw;
  if (!raw.startsWith("[")) {
    jsonText = await readFile(raw, "utf8");
  }

  const parsed = JSON.parse(jsonText) as unknown;
  if (!Array.isArray(parsed) || parsed.length !== 64) {
    throw new Error(`${envVarName} must point to a 64-byte Solana JSON keypair.`);
  }
  return Keypair.fromSecretKey(Uint8Array.from(parsed as number[]));
}

export function createSignedAnchorProgram(
  rpcUrl: string,
  signer: Keypair,
  programIdOverride?: string,
): { connection: Connection; provider: AnchorProvider; program: Program<LockIn> } {
  const connection = new Connection(rpcUrl, "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(signer), {
    commitment: "confirmed",
  });
  const idl = programIdOverride
    ? ({ ...lockInIdl, address: programIdOverride } as LockIn)
    : (lockInIdl as LockIn);
  const program = new Program<LockIn>(idl, provider);
  return { connection, provider, program };
}

export async function sendSettleTransactionWithAtas(
  program: Program<LockIn>,
  provider: AnchorProvider,
  cohort: OnChainCohortState,
  commitment: OnChainCommitment,
): Promise<string> {
  const policy = new PublicKey(cohort.cohortAddress);
  const learner = new PublicKey(commitment.learner);
  const mint = new PublicKey(cohort.testMint);
  const payer = provider.wallet.publicKey;
  const commitmentPda = deriveCommitmentPda(program.programId, policy, learner);
  const vaultPda = deriveVaultPda(program.programId, commitmentPda);
  const learnerToken = getAssociatedTokenAddressSync(
    mint,
    learner,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );

  const tx = new Transaction();
  tx.add(
    createAssociatedTokenAccountIdempotentInstruction(
      payer,
      learnerToken,
      learner,
      mint,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    ),
  );

  if (cohort.policyVersion === "v2") {
    const bonusPool = deriveBonusPoolPda(program.programId, policy);
    const bonusVault = getAssociatedTokenAddressSync(
      mint,
      bonusPool,
      true,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    );
    const settleV2Ix = await program.methods
      .settleCommitmentV2()
      .accountsStrict({
        policy,
        commitment: commitmentPda,
        learner,
        mint,
        learnerToken,
        vault: vaultPda,
        bonusPool,
        bonusVault,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
    tx.add(settleV2Ix);
    if (cohort.hybrid) {
      tx.add(
        ...buildHybridPaymentSettlementTransaction(
          cohort,
          commitment.learner,
          payer.toBase58(),
          false,
        ).instructions,
      );
    }
    if (cohort.openCourse) {
      tx.add(...buildFixedRewardSettlementTransaction(
        cohort,
        commitment.learner,
        payer.toBase58(),
        false,
      ).instructions);
    }
    return provider.sendAndConfirm(tx);
  }

  const slashDestination = new PublicKey(cohort.slashDestination);
  const slashToken = getAssociatedTokenAddressSync(
    mint,
    slashDestination,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
  const hasSlash = (commitment.funds?.slash ?? BigInt(0)) > BigInt(0);

  if (hasSlash) {
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        payer,
        slashToken,
        slashDestination,
        mint,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      ),
    );
  }

  const settleIx = await program.methods
    .settleCommitment()
    .accountsStrict({
      policy,
      commitment: commitmentPda,
      learner,
      mint,
      learnerToken,
      vault: vaultPda,
      tokenProgram: TOKEN_PROGRAM_ID,
      slashToken: hasSlash ? slashToken : null,
    })
    .instruction();
  tx.add(settleIx);

  return provider.sendAndConfirm(tx);
}

export async function sendReclaimHybridCashback(
  program: Program<LockIn>,
  provider: AnchorProvider,
  cohort: OnChainCohortState,
): Promise<string> {
  if (!cohort.hybrid) throw new Error("Cohort does not use Hybrid payments.");
  const policy = new PublicKey(cohort.cohortAddress);
  const mint = new PublicKey(cohort.testMint);
  const sponsor = new PublicKey(cohort.hybrid.sponsor);
  const offer = deriveHybridOfferPda(program.programId, policy);
  const sponsorToken = getAssociatedTokenAddressSync(mint, sponsor, true);
  const reclaim = await program.methods.reclaimUnusedHybridCashbackV2().accountsStrict({
    policy,
    enrollment: deriveEnrollmentPda(program.programId, policy),
    offer,
    mint,
    cashbackVault: deriveHybridCashbackVaultPda(program.programId, offer),
    sponsorToken,
    tokenProgram: TOKEN_PROGRAM_ID,
  }).instruction();
  return provider.sendAndConfirm(new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(provider.wallet.publicKey, sponsorToken, sponsor, mint),
    reclaim,
  ));
}

export async function sendFinalizeBonusPoolV2Transaction(
  program: Program<LockIn>,
  provider: AnchorProvider,
  cohort: OnChainCohortState,
): Promise<string> {
  const policy = new PublicKey(cohort.cohortAddress);
  const enrollment = deriveEnrollmentPda(program.programId, policy);
  const bonusPool = deriveBonusPoolPda(program.programId, policy);
  const ix = await program.methods
    .finalizeBonusPoolV2()
    .accountsStrict({
      policy,
      enrollment,
      bonusPool,
    })
    .instruction();
  return provider.sendAndConfirm(new Transaction().add(ix));
}

export async function sendClaimBonusV2Transaction(
  program: Program<LockIn>,
  provider: AnchorProvider,
  cohort: OnChainCohortState,
  commitment: OnChainCommitment,
): Promise<string> {
  const policy = new PublicKey(cohort.cohortAddress);
  const learner = new PublicKey(commitment.learner);
  const mint = new PublicKey(cohort.testMint);
  const payer = provider.wallet.publicKey;
  const commitmentPda = deriveCommitmentPda(program.programId, policy, learner);
  const bonusPool = deriveBonusPoolPda(program.programId, policy);
  const bonusVault = getAssociatedTokenAddressSync(
    mint,
    bonusPool,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
  const bonusClaim = deriveBonusClaimPda(program.programId, bonusPool, commitmentPda);
  const learnerToken = getAssociatedTokenAddressSync(
    mint,
    learner,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );

  const tx = new Transaction();
  tx.add(
    createAssociatedTokenAccountIdempotentInstruction(
      payer,
      learnerToken,
      learner,
      mint,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    ),
  );
  tx.add(
    await program.methods
      .claimBonusV2()
      .accountsStrict({
        payer,
        policy,
        commitment: commitmentPda,
        learner,
        mint,
        learnerToken,
        bonusPool,
        bonusVault,
        bonusClaim,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: new PublicKey("11111111111111111111111111111111"),
      })
      .instruction(),
  );
  return provider.sendAndConfirm(tx);
}

export async function buildCloseBonusPoolV2Transaction(
  program: Program<LockIn>,
  payer: PublicKey,
  cohort: OnChainCohortState,
): Promise<Transaction> {
  if (cohort.policyVersion !== "v2" || !cohort.v2) {
    throw new Error("Cohort does not use v2 bonus pool policy.");
  }
  const policy = new PublicKey(cohort.cohortAddress);
  const mint = new PublicKey(cohort.testMint);
  const bonusPool = deriveBonusPoolPda(program.programId, policy);
  const bonusVault = getAssociatedTokenAddressSync(
    mint,
    bonusPool,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
  const pool = cohort.v2.bonusPool;
  const reserveRemaining = pool.bonusBudget - pool.bonusPaid;
  const reserveOwner = new PublicKey(cohort.v2.reserve);
  // Allow off-curve PDA owners (for example multisig vault PDAs) for reserve and fee ATAs.
  const reserveToken = getAssociatedTokenAddressSync(
    mint,
    reserveOwner,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );

  const tx = new Transaction();
  if (reserveRemaining > BigInt(0)) {
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        payer,
        reserveToken,
        reserveOwner,
        mint,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      ),
    );
  }

  let feeToken: PublicKey | null = null;
  if (pool.feeAmount > BigInt(0) && cohort.v2.feeDestination) {
    const feeOwner = new PublicKey(cohort.v2.feeDestination);
    feeToken = getAssociatedTokenAddressSync(
      mint,
      feeOwner,
      true,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    );
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        payer,
        feeToken,
        feeOwner,
        mint,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      ),
    );
  }

  tx.add(
    await program.methods
      .closeBonusPoolV2()
      .accountsStrict({
        policy,
        mint,
        bonusPool,
        bonusVault,
        tokenProgram: TOKEN_PROGRAM_ID,
        reserveToken: reserveRemaining > BigInt(0) ? reserveToken : null,
        feeToken,
      })
      .instruction(),
  );
  return tx;
}

export async function sendCloseBonusPoolV2Transaction(
  program: Program<LockIn>,
  provider: AnchorProvider,
  cohort: OnChainCohortState,
): Promise<string> {
  const tx = await buildCloseBonusPoolV2Transaction(program, provider.wallet.publicKey, cohort);
  return provider.sendAndConfirm(tx);
}

export function evaluateDueReminders(
  commitment: OnChainCommitment,
  cohort: OnChainCohortState,
  nowUnix: number,
): DueReminder[] {
  const due: DueReminder[] = [];

  if (commitment.state === "ACTIVE") {
    const secondsUntilCutoff = commitment.cutoffAt - nowUnix;
    if (commitment.withdrawnAt === null && secondsUntilCutoff > 0) {
      if (secondsUntilCutoff <= 72 * 3600) {
        due.push({
          type: "CUTOFF_72H",
          audience: "learner",
          message: `Wallet ${commitment.learner} has under 72 hours left before submission cutoff.`,
        });
      }
      if (secondsUntilCutoff <= 24 * 3600) {
        due.push({
          type: "CUTOFF_24H",
          audience: "learner",
          message: `Wallet ${commitment.learner} has under 24 hours left before submission cutoff.`,
        });
      }
    }

    if (nowUnix >= commitment.cutoffAt && nowUnix < commitment.reviewDueAt) {
      const elapsedReview = nowUnix - commitment.cutoffAt;
      if (elapsedReview >= 24 * 3600) {
        due.push({
          type: "REVIEW_SLA_24H",
          audience: "ops",
          message: `Initial review for ${commitment.learner} has passed 24h of ${Math.round(cohort.reviewSeconds / 3600)}h SLA.`,
        });
      }
      if (elapsedReview >= 36 * 3600) {
        due.push({
          type: "REVIEW_SLA_36H",
          audience: "ops",
          message: `URGENT: Initial review for ${commitment.learner} has passed 36h of ${Math.round(cohort.reviewSeconds / 3600)}h SLA.`,
        });
      }
    }
  }

  if (commitment.state === "PROVISIONAL_FAIL") {
    due.push({
      type: "PROVISIONAL_FAIL_NOTICE",
      audience: "learner",
      message: `Provisional fail published for ${commitment.learner}. Appeal window is open.`,
    });
  }

  if (
    commitment.state === "APPEALED" &&
    commitment.appealReviewDueAt !== null &&
    nowUnix < commitment.appealReviewDueAt
  ) {
    const remaining = commitment.appealReviewDueAt - nowUnix;
    if (remaining <= 24 * 3600) {
      due.push({
        type: "APPEAL_SLA_48H",
        audience: "ops",
        message: `URGENT: Appeal review for ${commitment.learner} has under 24h left before timeout refund.`,
      });
    }
  }

  return due;
}

export interface ReconciliationSummary {
  totalCommitments: number;
  activeCount: number;
  finalCount: number;
  settledCount: number;
  totalPrincipal: bigint;
  totalRefund: bigint;
  totalSlash: bigint;
  mismatchCommitments: string[];
}

export function reconcileCohortCommitments(
  commitments: readonly OnChainCommitment[],
): ReconciliationSummary {
  let activeCount = 0;
  let finalCount = 0;
  let settledCount = 0;
  let totalPrincipal = BigInt(0);
  let totalRefund = BigInt(0);
  let totalSlash = BigInt(0);
  const mismatchCommitments: string[] = [];

  for (const item of commitments) {
    totalPrincipal += item.principal;
    if (item.state === "FINAL") finalCount += 1;
    else if (item.state === "SETTLED") settledCount += 1;
    else activeCount += 1;

    if (item.state === "FINAL" || item.state === "SETTLED") {
      if (!item.funds) {
        mismatchCommitments.push(item.address);
        continue;
      }
      totalRefund += item.funds.refund;
      totalSlash += item.funds.slash;
      if (item.funds.refund + item.funds.slash !== item.principal) {
        mismatchCommitments.push(item.address);
      }
    }
  }

  return {
    totalCommitments: commitments.length,
    activeCount,
    finalCount,
    settledCount,
    totalPrincipal,
    totalRefund,
    totalSlash,
    mismatchCommitments,
  };
}

export const NON_RETRYABLE_CHAIN_ERRORS = [
  "CommitmentNotFinal",
  "CommitmentNotActive",
  "InvalidSubmissionTime",
  "ReviewWindowClosed",
  "ReviewExpired",
  "AppealWindowOpen",
  "AppealExpired",
  "WindowStillOpen",
  "ReviewNotTimedOut",
  "AccountAlreadyInitialized",
  "UnauthorizedVerifier",
  "UnauthorizedReviewer",
  "UnauthorizedOperator",
  "UnauthorizedProtocol",
  "SlashCapExceeded",
  "InvalidPoolRoles",
  "InvalidPoolDestination",
  "PoolNotOpen",
  "PoolNotReady",
  "PoolNotFinalized",
  "BonusClaimExpired",
  "NoBonusAvailable",
  "BonusClaimWindowOpen",
  "MissingIncidentReason",
  "IncidentWindowClosed",
  "WrongMint",
  "ConstraintAssociated",
  "ConstraintTokenOwner",
] as const;

export function isRetryableChainError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return !NON_RETRYABLE_CHAIN_ERRORS.some((token) => message.includes(token));
}

export class RetryExhaustedError extends Error {
  readonly attempts: number;
  readonly lastError: unknown;

  constructor(message: string, attempts: number, lastError: unknown) {
    super(message);
    this.name = "RetryExhaustedError";
    this.attempts = attempts;
    this.lastError = lastError;
  }
}

export async function executeWithRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
    shouldRetry?: (error: unknown) => boolean;
  } = {},
): Promise<{ value: T; attempts: number }> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 1000);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 10_000);
  const sleep = options.sleep ?? (async (ms: number) => {
    await sleepMs(ms);
  });
  const shouldRetry = options.shouldRetry ?? isRetryableChainError;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const value = await operation();
      return { value, attempts: attempt };
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !shouldRetry(error)) {
        const message = error instanceof Error ? error.message : String(error);
        throw new RetryExhaustedError(message, attempt, error);
      }
      const delayMs = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      await sleep(delayMs);
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new RetryExhaustedError(message, maxAttempts, lastError);
}

export interface ExistingSettlementJob {
  status: string;
  attempts: number;
  updatedAt: Date;
}

export function shouldAttemptJobNow(
  existingJob: ExistingSettlementJob | null,
  now: Date = new Date(),
  options: {
    maxTotalAttempts?: number;
    baseCooldownSeconds?: number;
    maxCooldownSeconds?: number;
  } = {},
): boolean {
  if (!existingJob) return true;
  if (existingJob.status === "CONFIRMED") return false;

  const maxTotalAttempts = options.maxTotalAttempts ?? 12;
  if (existingJob.attempts >= maxTotalAttempts) return false;

  const baseCooldownSeconds = options.baseCooldownSeconds ?? 30;
  const maxCooldownSeconds = options.maxCooldownSeconds ?? 3600;
  const cooldownSeconds = Math.min(
    maxCooldownSeconds,
    baseCooldownSeconds * 2 ** Math.max(0, existingJob.attempts - 1),
  );
  const nextRetryAtMs = existingJob.updatedAt.getTime() + cooldownSeconds * 1000;
  return now.getTime() >= nextRetryAtMs;
}

export async function dispatchReminderWebhook(
  webhookUrl: string,
  payload: {
    commitmentAddress: string;
    wallet: string;
    reminder: DueReminder;
  },
): Promise<{ channel: "webhook" | "log"; status: "SENT" | "LOGGED" | "FAILED" }> {
  if (!webhookUrl) {
    console.log(
      `[reminder:${payload.reminder.type}] (${payload.reminder.audience}) ${payload.reminder.message}`,
    );
    return { channel: "log", status: "LOGGED" };
  }

  try {
    await executeWithRetry(
      async () => {
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: `[Lock-In ${payload.reminder.type}] ${payload.reminder.message}`,
            ...payload,
          }),
        });
        if (!res.ok) {
          throw new Error(`Webhook responded with HTTP ${res.status}`);
        }
      },
      { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 4000, shouldRetry: () => true },
    );
    return { channel: "webhook", status: "SENT" };
  } catch {
    return { channel: "webhook", status: "FAILED" };
  }
}
