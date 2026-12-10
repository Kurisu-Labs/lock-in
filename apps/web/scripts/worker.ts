import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { BN } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";
import type { Pool } from "pg";
import { buildFixedRewardSettlementTransaction } from "../lib/client/escrow";
import { computeLearnerBonusAmount } from "../lib/bonus-pool";
import { processAdminReviewJobs } from "../lib/server/admin-review";
import {
  PostgresB2bWorkerStore,
  runB2bWorkerCycle,
} from "../lib/server/b2b-worker";
import { getServerConfig } from "../lib/server/config";
import { toRfc3339Seconds } from "../lib/server/crypto";
import { createDbPool } from "../lib/server/db";
import { loadLocalEnv } from "../lib/server/env-loader";
import { buildApprovedCohortMappings } from "../lib/server/pass-proof";
import {
  type ExistingSettlementJob,
  RetryExhaustedError,
  createSignedAnchorProgram,
  dispatchReminderWebhook,
  evaluateDueReminders,
  executeWithRetry,
  loadKeypairFromEnv,
  reconcileCohortCommitments,
  sendClaimBonusV2Transaction,
  sendCloseBonusPoolV2Transaction,
  sendFinalizeBonusPoolV2Transaction,
  sendSettleTransactionWithAtas,
  shouldAttemptJobNow,
} from "../lib/server/ops-core";
import {
  PostgresAutoPassStore,
  type WorkerJobType,
  processCommitmentReview,
} from "../lib/server/review-routing";
import {
  type OnChainCohortState,
  type OnChainCommitment,
  SolanaChainClient,
  deriveBonusPoolPda,
} from "../lib/server/solana";

async function upsertSnapshot(
  pool: Pool,
  cohort: OnChainCohortState,
  commitment: OnChainCommitment,
): Promise<void> {
  await pool.query(
    `
    INSERT INTO commitment_snapshots (
      commitment_address, cohort_id, wallet, state, outcome,
      principal, refund, slash, locked_at, cutoff_at, withdrawn_at,
      review_due_at, appeal_closes_at, appeal_review_due_at,
      finalized_at, settled_at, synced_at
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10, $11,
      $12, $13, $14,
      $15, $16, NOW()
    )
    ON CONFLICT (commitment_address) DO UPDATE SET
      state = EXCLUDED.state,
      outcome = EXCLUDED.outcome,
      refund = EXCLUDED.refund,
      slash = EXCLUDED.slash,
      cutoff_at = EXCLUDED.cutoff_at,
      withdrawn_at = EXCLUDED.withdrawn_at,
      review_due_at = EXCLUDED.review_due_at,
      appeal_closes_at = EXCLUDED.appeal_closes_at,
      appeal_review_due_at = EXCLUDED.appeal_review_due_at,
      finalized_at = EXCLUDED.finalized_at,
      settled_at = EXCLUDED.settled_at,
      synced_at = NOW()
    `,
    [
      commitment.address,
      cohort.cohortId,
      commitment.learner,
      commitment.state,
      commitment.outcome,
      commitment.principal.toString(),
      commitment.funds ? commitment.funds.refund.toString() : null,
      commitment.funds ? commitment.funds.slash.toString() : null,
      toRfc3339Seconds(commitment.lockedAt),
      toRfc3339Seconds(commitment.cutoffAt),
      commitment.withdrawnAt !== null ? toRfc3339Seconds(commitment.withdrawnAt) : null,
      toRfc3339Seconds(commitment.reviewDueAt),
      commitment.appealClosesAt !== null ? toRfc3339Seconds(commitment.appealClosesAt) : null,
      commitment.appealReviewDueAt !== null
        ? toRfc3339Seconds(commitment.appealReviewDueAt)
        : null,
      commitment.finalizedAt !== null ? toRfc3339Seconds(commitment.finalizedAt) : null,
      commitment.settledAt !== null ? toRfc3339Seconds(commitment.settledAt) : null,
    ],
  );
}

async function getSettlementJob(
  pool: Pool,
  commitmentAddress: string,
  jobType: WorkerJobType,
): Promise<ExistingSettlementJob | null> {
  const result = await pool.query<{
    status: string;
    attempts: number;
    updated_at: Date | string;
  }>(
    `
    SELECT status, attempts, updated_at
    FROM settlement_jobs
    WHERE commitment_address = $1 AND job_type = $2
    LIMIT 1
    `,
    [commitmentAddress, jobType],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    status: row.status,
    attempts: row.attempts,
    updatedAt: new Date(row.updated_at),
  };
}

async function recordSettlementJob(
  pool: Pool,
  commitmentAddress: string,
  jobType: WorkerJobType,
  status: "CONFIRMED" | "FAILED",
  txSignature: string | null,
  lastError: string | null,
  attemptIncrement = 1,
): Promise<void> {
  await pool.query(
    `
    INSERT INTO settlement_jobs (id, commitment_address, job_type, status, attempts, tx_signature, last_error, updated_at)
    VALUES ($1, $2, $3, $4, $7, $5, $6, clock_timestamp())
    ON CONFLICT (commitment_address, job_type) DO UPDATE SET
      status = EXCLUDED.status,
      attempts = settlement_jobs.attempts + $7,
      tx_signature = COALESCE(EXCLUDED.tx_signature, settlement_jobs.tx_signature),
      last_error = EXCLUDED.last_error,
      updated_at = clock_timestamp()
    WHERE settlement_jobs.status <> 'CONFIRMED'
       OR (
         EXCLUDED.status = 'CONFIRMED'
         AND settlement_jobs.tx_signature IS NULL
         AND EXCLUDED.tx_signature IS NOT NULL
       )
    `,
    [
      randomUUID(),
      commitmentAddress,
      jobType,
      status,
      txSignature,
      lastError,
      Math.max(1, attemptIncrement),
    ],
  );
}

async function runWorkerCycle(pool: Pool, chain: SolanaChainClient): Promise<void> {
  const config = getServerConfig();
  if (!config.cohortAddress) {
    console.log("[worker] LOCKIN_COHORT_ADDRESS not set; skipping cycle.");
    return;
  }

  const cohort = await chain.getCohort(config.cohortAddress);
  if (!cohort) {
    console.log(`[worker] Cohort ${config.cohortAddress} not found on-chain.`);
    return;
  }

  const chainNow = await chain.getChainUnixTime();
  const wallets = cohort.openCourse
    ? await chain.listOpenCourseLearnerWallets(cohort.cohortAddress)
    : (await pool.query<{ wallet: string }>(
    `
    SELECT DISTINCT wallet FROM (
      SELECT wallet FROM invitations WHERE cohort_id = $1
      UNION
      SELECT wallet FROM commitment_snapshots WHERE cohort_id = $1
    ) AS tracked
    `,
    [cohort.cohortId],
  )).rows.map(({ wallet }) => wallet);

  const relayer = process.env.LOCKIN_RELAYER_KEYPAIR
    ? await loadKeypairFromEnv("LOCKIN_RELAYER_KEYPAIR")
    : null;
  const signed = relayer
    ? createSignedAnchorProgram(config.rpcUrl, relayer, cohort.programId)
    : null;

  const verifier = process.env.LOCKIN_VERIFIER_KEYPAIR
    ? await loadKeypairFromEnv("LOCKIN_VERIFIER_KEYPAIR")
    : null;
  const verifierProgram = verifier
    ? createSignedAnchorProgram(config.rpcUrl, verifier, cohort.programId)
    : null;

  // Execute pending B2B signed-attestation decisions across all approved cohorts first.
  const approvedCohortAddresses = buildApprovedCohortMappings(config).map(
    (entry) => entry.policyAddress,
  );
  const b2bStore = new PostgresB2bWorkerStore(pool);
  let b2bSummary = {
    processed: 0,
    confirmed: 0,
    reconciled: 0,
    waitingForCutoff: 0,
    failed: 0,
    retryScheduled: 0,
    skipped: 0,
  };
  try {
    b2bSummary = await runB2bWorkerCycle({
      cohortAddresses: approvedCohortAddresses.length > 0 ? approvedCohortAddresses : undefined,
      chainClient: chain,
      store: b2bStore,
      verifierWallet: verifier ? verifier.publicKey.toBase58() : null,
      sender:
        verifier && verifierProgram
          ? {
              async sendRecordPass({
                cohort: targetCohort,
                commitment: targetCommitment,
                evaluatedAtSec,
              }) {
                const targetPolicyPubkey = new PublicKey(targetCohort.cohortAddress);
                const targetCommitmentPubkey = new PublicKey(targetCommitment.address);
                if (targetCohort.policyVersion === "v2") {
                  return verifierProgram.program.methods
                    .recordPassV2(new BN(evaluatedAtSec))
                    .accountsStrict({
                      verifier: verifier.publicKey,
                      policy: targetPolicyPubkey,
                      commitment: targetCommitmentPubkey,
                      bonusPool: deriveBonusPoolPda(
                        new PublicKey(targetCohort.programId),
                        targetPolicyPubkey,
                      ),
                    })
                    .rpc();
                }
                return verifierProgram.program.methods
                  .recordPass(new BN(evaluatedAtSec))
                  .accountsStrict({
                    verifier: verifier.publicKey,
                    policy: targetPolicyPubkey,
                    commitment: targetCommitmentPubkey,
                  })
                  .rpc();
              },
              async sendRecordProvisionalFail({
                cohort: targetCohort,
                commitment: targetCommitment,
              }) {
                const targetPolicyPubkey = new PublicKey(targetCohort.cohortAddress);
                const targetCommitmentPubkey = new PublicKey(targetCommitment.address);
                if (targetCohort.policyVersion === "v2") {
                  return verifierProgram.program.methods
                    .recordProvisionalFailV2()
                    .accountsStrict({
                      verifier: verifier.publicKey,
                      policy: targetPolicyPubkey,
                      commitment: targetCommitmentPubkey,
                    })
                    .rpc();
                }
                return verifierProgram.program.methods
                  .recordProvisionalFail()
                  .accountsStrict({
                    verifier: verifier.publicKey,
                    policy: targetPolicyPubkey,
                    commitment: targetCommitmentPubkey,
                  })
                  .rpc();
              },
            }
          : null,
      cycleNow: new Date(),
    });
  } catch (error) {
    console.warn(
      "[worker] B2B decision pass skipped due to error:",
      error instanceof Error ? error.message : String(error),
    );
  }

  const verifierMatchesCohort = verifier?.publicKey.toBase58() === cohort.verifier;
  if (verifier && !verifierMatchesCohort) {
    console.warn(
      "[worker] LOCKIN_VERIFIER_KEYPAIR does not match cohort policy verifier; skipping auto-pass.",
    );
  }
  const activeVerifier = verifier && verifierMatchesCohort ? verifier : null;
  const verifierSigned = activeVerifier ? verifierProgram : null;
  let adminReview = { confirmed: 0, failed: 0 };
  try {
    adminReview = await processAdminReviewJobs({
      pool,
      chain,
      cohort,
      courseId: config.course.courseId,
      rpcUrl: config.rpcUrl,
      verifier: activeVerifier,
    });
  } catch (error) {
    const missingJobsTable = error instanceof Error && "code" in error && error.code === "42P01";
    if (!missingJobsTable) console.warn("[worker] Admin review cycle failed:", error);
  }

  const autoPassStore = new PostgresAutoPassStore(pool);
  const syncedCommitments: OnChainCommitment[] = [];
  let autoPassedCount = 0;
  let mentorQueueCount = 0;

  for (const wallet of wallets) {
    const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
    if (!commitment) continue;

    let current = commitment;
    await upsertSnapshot(pool, cohort, current);

    const cycleNow = new Date();
    const isV2 = cohort.policyVersion === "v2";
    const policyPubkey = new PublicKey(cohort.cohortAddress);
    const bonusPoolPubkey = isV2
      ? deriveBonusPoolPda(new PublicKey(cohort.programId), policyPubkey)
      : null;

    // 0. Quiz-only course auto-pass via verifier signer; artifact/human cases route to mentor queue.
    const reviewResult = await processCommitmentReview({
      courseId: config.course.courseId,
      cohort,
      commitment: current,
      chainNow,
      cycleNow,
      store: autoPassStore,
      verifierWallet: activeVerifier ? activeVerifier.publicKey.toBase58() : null,
      sendRecordPass:
        verifierSigned && activeVerifier
          ? (receivedAtSec) =>
              isV2 && bonusPoolPubkey
                ? verifierSigned.program.methods
                    .recordPassV2(new BN(receivedAtSec))
                    .accountsStrict({
                      verifier: activeVerifier.publicKey,
                      policy: policyPubkey,
                      commitment: new PublicKey(current.address),
                      bonusPool: bonusPoolPubkey,
                    })
                    .rpc()
                : verifierSigned.program.methods
                    .recordPass(new BN(receivedAtSec))
                    .accountsStrict({
                      verifier: activeVerifier.publicKey,
                      policy: policyPubkey,
                      commitment: new PublicKey(current.address),
                    })
                    .rpc()
          : undefined,
    });
    if (reviewResult.outcome === "CONFIRMED") {
      autoPassedCount += 1;
      const refreshed = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
      if (refreshed.commitment) {
        current = refreshed.commitment;
        await upsertSnapshot(pool, cohort, current);
      }
    } else if (reviewResult.outcome === "MENTOR_QUEUE") {
      mentorQueueCount += 1;
    }

    // 1. Permissionless finalization after appeal window expires (with backoff retry).
    if (
      signed &&
      current.state === "PROVISIONAL_FAIL" &&
      current.appealClosesAt !== null &&
      chainNow >= current.appealClosesAt
    ) {
      const priorJob = await getSettlementJob(pool, current.address, "FINALIZE_UNAPPEALED");
      if (shouldAttemptJobNow(priorJob, cycleNow)) {
        try {
          const { value: sig, attempts } = await executeWithRetry(() =>
            isV2
              ? signed.program.methods
                  .finalizeUnappealedFailV2()
                  .accountsStrict({
                    policy: policyPubkey,
                    commitment: new PublicKey(current.address),
                  })
                  .rpc()
              : signed.program.methods
                  .finalizeUnappealedFail()
                  .accountsStrict({
                    policy: policyPubkey,
                    commitment: new PublicKey(current.address),
                  })
                  .rpc(),
          );
          await recordSettlementJob(
            pool,
            current.address,
            "FINALIZE_UNAPPEALED",
            "CONFIRMED",
            sig,
            null,
            attempts,
          );
          const refreshed = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
          if (refreshed.commitment) {
            current = refreshed.commitment;
            await upsertSnapshot(pool, cohort, current);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const attempts = error instanceof RetryExhaustedError ? error.attempts : 1;
          await recordSettlementJob(
            pool,
            current.address,
            "FINALIZE_UNAPPEALED",
            "FAILED",
            null,
            message,
            attempts,
          );
        }
      }
    }

    // 2. Permissionless timeout cancellation (48h initial review or 72h appeal review).
    const initialTimedOut = current.state === "ACTIVE" && chainNow >= current.reviewDueAt;
    const appealTimedOut =
      current.state === "APPEALED" &&
      current.appealReviewDueAt !== null &&
      chainNow >= current.appealReviewDueAt;
    if (signed && (initialTimedOut || appealTimedOut)) {
      const priorJob = await getSettlementJob(pool, current.address, "CANCEL_TIMED_OUT");
      if (shouldAttemptJobNow(priorJob, cycleNow)) {
        try {
          const { value: sig, attempts } = await executeWithRetry(() =>
            isV2
              ? signed.program.methods
                  .cancelTimedOutV2()
                  .accountsStrict({
                    policy: policyPubkey,
                    commitment: new PublicKey(current.address),
                  })
                  .rpc()
              : signed.program.methods
                  .cancelTimedOut()
                  .accountsStrict({
                    policy: policyPubkey,
                    commitment: new PublicKey(current.address),
                  })
                  .rpc(),
          );
          await recordSettlementJob(
            pool,
            current.address,
            "CANCEL_TIMED_OUT",
            "CONFIRMED",
            sig,
            null,
            attempts,
          );
          const refreshed = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
          if (refreshed.commitment) {
            current = refreshed.commitment;
            await upsertSnapshot(pool, cohort, current);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const attempts = error instanceof RetryExhaustedError ? error.attempts : 1;
          await recordSettlementJob(
            pool,
            current.address,
            "CANCEL_TIMED_OUT",
            "FAILED",
            null,
            message,
            attempts,
          );
        }
      }
    }

    // 3. Automatic settlement with idempotent ATA creation when state reaches FINAL.
    const needsRewardRecovery = Boolean(cohort.openCourse) && current.state === "SETTLED" &&
      (await chain.getFixedRewardReceipt(current.address))?.settledAt === null;
    if (signed && (current.state === "FINAL" || needsRewardRecovery)) {
      const priorJob = await getSettlementJob(pool, current.address, "SETTLE");
      if (shouldAttemptJobNow(priorJob, cycleNow)) {
        try {
          const { value: sig, attempts } = await executeWithRetry(() => needsRewardRecovery
            ? signed.provider.sendAndConfirm(buildFixedRewardSettlementTransaction(
                cohort,
                current.learner,
                signed.provider.wallet.publicKey.toBase58(),
              ))
            : sendSettleTransactionWithAtas(signed.program, signed.provider, cohort, current));
          await recordSettlementJob(
            pool,
            current.address,
            "SETTLE",
            "CONFIRMED",
            sig,
            null,
            attempts,
          );
          const refreshed = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
          if (refreshed.commitment) {
            current = refreshed.commitment;
            await upsertSnapshot(pool, cohort, current);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const attempts = error instanceof RetryExhaustedError ? error.attempts : 1;
          await recordSettlementJob(
            pool,
            current.address,
            "SETTLE",
            "FAILED",
            null,
            message,
            attempts,
          );
        }
      }
    }

    // 4. Idempotent reminders & SLA alerts.
    const dueReminders = evaluateDueReminders(current, cohort, chainNow);
    for (const reminder of dueReminders) {
      const existing = await pool.query(
        "SELECT 1 FROM reminder_logs WHERE commitment_address = $1 AND reminder_type = $2",
        [current.address, reminder.type],
      );
      if (existing.rowCount && existing.rowCount > 0) continue;

      const sent = await dispatchReminderWebhook(config.reminderWebhookUrl, {
        commitmentAddress: current.address,
        wallet: current.learner,
        reminder,
      });

      await pool.query(
        `
        INSERT INTO reminder_logs (id, commitment_address, wallet, reminder_type, channel, status, payload_json)
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
        ON CONFLICT (commitment_address, reminder_type) DO NOTHING
        `,
        [
          randomUUID(),
          current.address,
          current.learner,
          reminder.type,
          sent.channel,
          sent.status,
          JSON.stringify(reminder),
        ],
      );
    }

    syncedCommitments.push(current);
  }

  // 5. Permissionless v2 bonus pool lifecycle: finalize snapshot, relay eligible claims, close pool.
  let bonusClaimsRelayed = 0;
  if (signed && cohort.policyVersion === "v2" && !cohort.openCourse) {
    let latestCohort = (await chain.getCohort(config.cohortAddress)) ?? cohort;
    const poolMeta = latestCohort.v2;
    if (
      poolMeta &&
      poolMeta.bonusPool.status === "OPEN" &&
      chainNow >= latestCohort.enrollmentClosesAt &&
      poolMeta.bonusPool.settledCount === latestCohort.enrolledCount
    ) {
      try {
        await executeWithRetry(() =>
          sendFinalizeBonusPoolV2Transaction(signed.program, signed.provider, latestCohort),
        );
        latestCohort = (await chain.getCohort(config.cohortAddress)) ?? latestCohort;
      } catch (error) {
        console.warn("[worker] finalize_bonus_pool_v2 skipped/failed:", error);
      }
    }

    const activePool = latestCohort.v2;
    if (
      activePool &&
      activePool.bonusPool.status === "FINALIZED" &&
      activePool.bonusPool.claimDeadlineAt !== null &&
      chainNow < activePool.bonusPool.claimDeadlineAt &&
      activePool.bonusPool.bonusBudget > BigInt(0) &&
      activePool.bonusPool.passingStakeTotal > BigInt(0)
    ) {
      for (const commitment of syncedCommitments) {
        if (commitment.state !== "SETTLED" || commitment.outcome !== "PASS") continue;
        const claimable = computeLearnerBonusAmount({
          bonusBudget: activePool.bonusPool.bonusBudget,
          passingStakeTotal: activePool.bonusPool.passingStakeTotal,
          principal: commitment.principal,
          bonusCapBps: activePool.bonusCapBps,
        });
        if (claimable <= BigInt(0)) continue;
        const existingClaim = await chain.getBonusClaim(
          latestCohort.cohortAddress,
          commitment.address,
        );
        if (existingClaim) continue;
        try {
          await executeWithRetry(() =>
            sendClaimBonusV2Transaction(signed.program, signed.provider, latestCohort, commitment),
          );
          bonusClaimsRelayed += 1;
        } catch (error) {
          console.warn(
            `[worker] claim_bonus_v2 failed for ${commitment.learner}:`,
            error instanceof Error ? error.message : String(error),
          );
        }
      }
      latestCohort = (await chain.getCohort(config.cohortAddress)) ?? latestCohort;
    }

    const closingPool = latestCohort.v2;
    if (
      closingPool &&
      closingPool.bonusPool.status === "FINALIZED" &&
      ((closingPool.bonusPool.claimDeadlineAt !== null &&
        chainNow >= closingPool.bonusPool.claimDeadlineAt) ||
        closingPool.bonusPool.passingStakeTotal === BigInt(0) ||
        closingPool.bonusPool.bonusBudget === BigInt(0))
    ) {
      try {
        await executeWithRetry(() =>
          sendCloseBonusPoolV2Transaction(signed.program, signed.provider, latestCohort),
        );
      } catch (error) {
        console.warn("[worker] close_bonus_pool_v2 skipped/failed:", error);
      }
    }
  }

  const reconciliation = reconcileCohortCommitments(syncedCommitments);
  console.log(
    `[worker] synced=${reconciliation.totalCommitments} active=${reconciliation.activeCount} final=${reconciliation.finalCount} settled=${reconciliation.settledCount} autoPassed=${autoPassedCount} mentorQueue=${mentorQueueCount} adminReviewConfirmed=${adminReview.confirmed} adminReviewFailed=${adminReview.failed} b2bConfirmed=${b2bSummary.confirmed + b2bSummary.reconciled} b2bWaiting=${b2bSummary.waitingForCutoff} b2bFailed=${b2bSummary.failed} bonusClaims=${bonusClaimsRelayed} mismatches=${reconciliation.mismatchCommitments.length}`,
  );
}

async function main() {
  await loadLocalEnv();
  const config = getServerConfig();
  if (!config.databaseUrl) {
    throw new Error("LOCKIN_DATABASE_URL is required to run the sync worker.");
  }

  const args = process.argv.slice(2);
  const runOnce = args.includes("--once") || !args.includes("--interval-seconds");
  const intervalIdx = args.indexOf("--interval-seconds");
  const intervalSeconds =
    intervalIdx >= 0 ? Math.max(5, Number(args[intervalIdx + 1] ?? 60)) : 60;

  const pool = createDbPool(config.databaseUrl);
  const chain = new SolanaChainClient(config.rpcUrl, config.programId);

  let stopping = false;
  const onStop = () => {
    stopping = true;
  };
  process.on("SIGINT", onStop);
  process.on("SIGTERM", onStop);

  try {
    while (!stopping) {
      await runWorkerCycle(pool, chain);
      if (runOnce || stopping) break;
      await delay(intervalSeconds * 1000);
    }
  } finally {
    process.off("SIGINT", onStop);
    process.off("SIGTERM", onStop);
    await pool.end();
  }
}

main().catch((error) => {
  console.error("worker error:", error);
  process.exit(1);
});
