import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { B2bExecutionErrorCode } from "../b2b/attestation";
import type { B2bDecisionAction } from "./b2b-verifier";
import {
  RetryExhaustedError,
  executeWithRetry,
  shouldAttemptJobNow,
} from "./ops-core";
import type { ChainClient, OnChainCohortState, OnChainCommitment } from "./solana";

if (typeof window !== "undefined") {
  throw new Error(
    "apps/web/lib/server/b2b-worker.ts is server-only and must never be imported in browser code.",
  );
}

// Longer than worst-case 3 send retries + Solana confirmation waits so two workers
// cannot overlap mid-send.
export const DEFAULT_B2B_LEASE_SECONDS = 180;
export const DEFAULT_B2B_MAX_TOTAL_ATTEMPTS = 5;

export interface PendingB2bDecisionRow {
  issuerId: string;
  decisionId: string;
  reviewDecisionId: string;
  commitmentAddress: string;
  cohortAddress: string;
  cohortId: string;
  courseId: string;
  learnerWallet: string;
  policyVersion: "v1" | "v2";
  outcome: "PASS" | "PROVISIONAL_FAIL";
  action: B2bDecisionAction;
  reason: string;
  evaluatedAtSec: number;
  createdAt: Date;
  updatedAt: Date;
  sendAttemptedAt: Date | null;
  attemptCount: number;
  lastAttemptAt: Date | null;
}

export interface B2bWorkerStore {
  listPendingDecisions(cohortAddresses?: readonly string[]): Promise<PendingB2bDecisionRow[]>;
  claimPendingDecision(
    reviewDecisionId: string,
    leaseSeconds?: number,
  ): Promise<{ claimToken: string } | null>;
  markSendAttempted(params: {
    reviewDecisionId: string;
    claimToken: string;
    attemptedAt: Date;
  }): Promise<void>;
  markConfirmed(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    txSignature: string | null;
    confirmedAt: Date;
    attempts: number;
  }): Promise<boolean>;
  markFailed(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    errorCode: B2bExecutionErrorCode;
    errorMessage: string;
    attempts: number;
    claimToken?: string;
  }): Promise<boolean>;
  recordRetryBackoff(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    errorMessage: string;
    attempts: number;
    claimToken?: string;
  }): Promise<void>;
}

export class PostgresB2bWorkerStore implements B2bWorkerStore {
  constructor(private readonly pool: Pool) {}

  async listPendingDecisions(
    cohortAddresses?: readonly string[],
  ): Promise<PendingB2bDecisionRow[]> {
    const hasFilter = cohortAddresses !== undefined && cohortAddresses.length > 0;
    const result = await this.pool.query<{
      issuer_id: string;
      decision_id: string;
      review_decision_id: string;
      commitment_address: string;
      cohort_address: string;
      cohort_id: string;
      course_id: string;
      learner_wallet: string;
      policy_version: "v1" | "v2";
      outcome: "PASS" | "PROVISIONAL_FAIL";
      action: B2bDecisionAction;
      reason: string;
      evaluated_at: Date | string;
      created_at: Date | string;
      updated_at: Date | string;
      send_attempted_at: Date | string | null;
      attempt_count: number;
      last_attempt_at: Date | string | null;
    }>(
      hasFilter
        ? `
          SELECT
            a.issuer_id,
            a.decision_id,
            a.review_decision_id,
            a.commitment_address,
            a.cohort_address,
            a.cohort_id,
            a.course_id,
            a.learner_wallet,
            a.policy_version,
            a.outcome,
            rd.action,
            a.reason,
            a.evaluated_at,
            a.created_at,
            COALESCE(rd.updated_at, rd.created_at) AS updated_at,
            a.send_attempted_at,
            a.attempt_count,
            a.last_attempt_at
          FROM b2b_attestations AS a
          JOIN review_decisions AS rd ON rd.id = a.review_decision_id
          WHERE rd.tx_status = 'PENDING'
            AND a.cohort_address = ANY($1::text[])
          ORDER BY a.created_at ASC
          `
        : `
          SELECT
            a.issuer_id,
            a.decision_id,
            a.review_decision_id,
            a.commitment_address,
            a.cohort_address,
            a.cohort_id,
            a.course_id,
            a.learner_wallet,
            a.policy_version,
            a.outcome,
            rd.action,
            a.reason,
            a.evaluated_at,
            a.created_at,
            COALESCE(rd.updated_at, rd.created_at) AS updated_at,
            a.send_attempted_at,
            a.attempt_count,
            a.last_attempt_at
          FROM b2b_attestations AS a
          JOIN review_decisions AS rd ON rd.id = a.review_decision_id
          WHERE rd.tx_status = 'PENDING'
          ORDER BY a.created_at ASC
          `,
      hasFilter ? [cohortAddresses] : [],
    );

    return result.rows.map((row) => ({
      issuerId: row.issuer_id,
      decisionId: row.decision_id,
      reviewDecisionId: row.review_decision_id,
      commitmentAddress: row.commitment_address,
      cohortAddress: row.cohort_address,
      cohortId: row.cohort_id,
      courseId: row.course_id,
      learnerWallet: row.learner_wallet,
      policyVersion: row.policy_version,
      outcome: row.outcome,
      action: row.action,
      reason: row.reason,
      evaluatedAtSec: Math.floor(new Date(row.evaluated_at).getTime() / 1000),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      sendAttemptedAt: row.send_attempted_at ? new Date(row.send_attempted_at) : null,
      attemptCount: Number(row.attempt_count ?? 0),
      lastAttemptAt: row.last_attempt_at ? new Date(row.last_attempt_at) : null,
    }));
  }

  async claimPendingDecision(
    reviewDecisionId: string,
    leaseSeconds: number = DEFAULT_B2B_LEASE_SECONDS,
  ): Promise<{ claimToken: string } | null> {
    const leaseSec = Math.max(1, Math.floor(leaseSeconds));
    const nextClaimToken = randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [
        `lockin:b2b_worker:${reviewDecisionId}`,
      ]);

      const claimed = await client.query<{ claim_token: string }>(
        `
        UPDATE b2b_attestations AS a
        SET claim_token = $2::uuid,
            claimed_until = clock_timestamp() + ($3::double precision * INTERVAL '1 second')
        FROM review_decisions AS rd
        WHERE a.review_decision_id = $1
          AND rd.id = a.review_decision_id
          AND rd.tx_status = 'PENDING'
          AND (a.claimed_until IS NULL OR a.claimed_until <= clock_timestamp())
        RETURNING a.claim_token::text AS claim_token
        `,
        [reviewDecisionId, nextClaimToken, leaseSec],
      );

      await client.query("COMMIT");
      const row = claimed.rows[0];
      return row ? { claimToken: row.claim_token } : null;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async markSendAttempted(params: {
    reviewDecisionId: string;
    claimToken: string;
    attemptedAt: Date;
  }): Promise<void> {
    await this.pool.query(
      `
      UPDATE b2b_attestations
      SET send_attempted_at = COALESCE(send_attempted_at, $3::timestamptz)
      WHERE review_decision_id = $1
        AND claim_token = $2::uuid
      `,
      [params.reviewDecisionId, params.claimToken, params.attemptedAt.toISOString()],
    );
  }

  async markConfirmed(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    txSignature: string | null;
    confirmedAt: Date;
    attempts: number;
  }): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query<{ id: string }>(
        `
        UPDATE review_decisions
        SET tx_status = 'CONFIRMED',
            tx_signature = COALESCE($2::text, tx_signature),
            updated_at = clock_timestamp()
        WHERE id = $1
          AND (
            tx_status <> 'CONFIRMED'
            OR (tx_signature IS NULL AND $2::text IS NOT NULL)
          )
        RETURNING id
        `,
        [params.reviewDecisionId, params.txSignature],
      );

      const attUpdated = await client.query<{ attempt_count: number }>(
        `
        UPDATE b2b_attestations
        SET confirmed_at = COALESCE(confirmed_at, $3::timestamptz),
            error_code = NULL,
            error_message = NULL,
            claim_token = NULL,
            claimed_until = NULL,
            attempt_count = attempt_count + $4,
            last_attempt_at = clock_timestamp()
        WHERE issuer_id = $1 AND decision_id = $2
        RETURNING attempt_count
        `,
        [
          params.issuerId,
          params.decisionId,
          params.confirmedAt.toISOString(),
          Math.max(1, params.attempts),
        ],
      );
      const totalAttempts = Number(attUpdated.rows[0]?.attempt_count ?? Math.max(1, params.attempts));

      await client.query(
        `
        INSERT INTO settlement_jobs (id, commitment_address, job_type, status, attempts, tx_signature, last_error, updated_at)
        VALUES ($1, $2, 'B2B_DECISION', 'CONFIRMED', $3, $4, NULL, clock_timestamp())
        ON CONFLICT (commitment_address, job_type) DO UPDATE SET
          status = 'CONFIRMED',
          attempts = EXCLUDED.attempts,
          tx_signature = COALESCE(EXCLUDED.tx_signature, settlement_jobs.tx_signature),
          last_error = NULL,
          updated_at = clock_timestamp()
        `,
        [randomUUID(), params.commitmentAddress, totalAttempts, params.txSignature],
      );

      await client.query("COMMIT");
      return updated.rows.length > 0;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async markFailed(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    errorCode: B2bExecutionErrorCode;
    errorMessage: string;
    attempts: number;
    claimToken?: string;
  }): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query<{ id: string }>(
        `
        UPDATE review_decisions AS rd
        SET tx_status = 'FAILED',
            updated_at = clock_timestamp()
        FROM b2b_attestations AS a
        WHERE rd.id = $1
          AND a.review_decision_id = rd.id
          AND rd.tx_status = 'PENDING'
          AND ($2::uuid IS NULL OR a.claim_token = $2::uuid)
        RETURNING rd.id
        `,
        [params.reviewDecisionId, params.claimToken ?? null],
      );

      if (!updated.rows[0]) {
        await client.query("COMMIT");
        return false;
      }

      const attUpdated = await client.query<{ attempt_count: number }>(
        `
        UPDATE b2b_attestations
        SET confirmed_at = NULL,
            error_code = $3,
            error_message = $4,
            claim_token = NULL,
            claimed_until = NULL,
            attempt_count = attempt_count + $5,
            last_attempt_at = clock_timestamp()
        WHERE issuer_id = $1 AND decision_id = $2
        RETURNING attempt_count
        `,
        [
          params.issuerId,
          params.decisionId,
          params.errorCode,
          params.errorMessage,
          Math.max(1, params.attempts),
        ],
      );
      const totalAttempts = Number(attUpdated.rows[0]?.attempt_count ?? Math.max(1, params.attempts));

      await client.query(
        `
        INSERT INTO settlement_jobs (id, commitment_address, job_type, status, attempts, tx_signature, last_error, updated_at)
        VALUES ($1, $2, 'B2B_DECISION', 'FAILED', $3, NULL, $4, clock_timestamp())
        ON CONFLICT (commitment_address, job_type) DO UPDATE SET
          status = 'FAILED',
          attempts = EXCLUDED.attempts,
          last_error = EXCLUDED.last_error,
          updated_at = clock_timestamp()
        WHERE settlement_jobs.status <> 'CONFIRMED'
        `,
        [
          randomUUID(),
          params.commitmentAddress,
          totalAttempts,
          `${params.errorCode}: ${params.errorMessage}`,
        ],
      );

      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async recordRetryBackoff(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    errorMessage: string;
    attempts: number;
    claimToken?: string;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const attUpdated = await client.query<{ attempt_count: number }>(
        `
        UPDATE b2b_attestations
        SET attempt_count = attempt_count + $3,
            last_attempt_at = clock_timestamp(),
            claim_token = NULL,
            claimed_until = NULL
        WHERE issuer_id = $1
          AND decision_id = $2
          AND ($4::uuid IS NULL OR claim_token = $4::uuid)
        RETURNING attempt_count
        `,
        [
          params.issuerId,
          params.decisionId,
          Math.max(1, params.attempts),
          params.claimToken ?? null,
        ],
      );
      const totalAttempts = Number(attUpdated.rows[0]?.attempt_count ?? Math.max(1, params.attempts));

      await client.query(
        `
        UPDATE review_decisions
        SET updated_at = clock_timestamp()
        WHERE id = $1 AND tx_status = 'PENDING'
        `,
        [params.reviewDecisionId],
      );

      await client.query(
        `
        INSERT INTO settlement_jobs (id, commitment_address, job_type, status, attempts, tx_signature, last_error, updated_at)
        VALUES ($1, $2, 'B2B_DECISION', 'FAILED', $3, NULL, $4, clock_timestamp())
        ON CONFLICT (commitment_address, job_type) DO UPDATE SET
          status = 'FAILED',
          attempts = EXCLUDED.attempts,
          last_error = EXCLUDED.last_error,
          updated_at = clock_timestamp()
        WHERE settlement_jobs.status <> 'CONFIRMED'
        `,
        [randomUUID(), params.commitmentAddress, totalAttempts, params.errorMessage],
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

export type B2bExecutionResult =
  | { outcome: "CONFIRMED"; reviewDecisionId: string; txSignature: string; attempts: number }
  | { outcome: "RECONCILED_CONFIRMED"; reviewDecisionId: string }
  | { outcome: "WAITING_FOR_CUTOFF"; reviewDecisionId: string }
  | { outcome: "BACKOFF"; reviewDecisionId: string }
  | { outcome: "LOCKED_BY_OTHER_WORKER"; reviewDecisionId: string }
  | { outcome: "NO_VERIFIER_CONFIGURED"; reviewDecisionId: string }
  | { outcome: "VERIFIER_MISMATCH_SKIPPED"; reviewDecisionId: string }
  | { outcome: "RPC_UNAVAILABLE"; reviewDecisionId: string }
  | { outcome: "RETRY_SCHEDULED"; reviewDecisionId: string; attempts: number }
  | {
      outcome: "FAILED";
      reviewDecisionId: string;
      errorCode: B2bExecutionErrorCode;
      errorMessage: string;
    };

export interface B2bChainDecisionSender {
  sendRecordPass(params: {
    cohort: OnChainCohortState;
    commitment: OnChainCommitment;
    evaluatedAtSec: number;
  }): Promise<string>;
  sendRecordProvisionalFail(params: {
    cohort: OnChainCohortState;
    commitment: OnChainCommitment;
  }): Promise<string>;
}

export function isDeterministicChainRejection(error: unknown): boolean {
  const text =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";
  return /AnchorError|Error Code:|custom program error|InstructionError|Constraint|InvalidState|Window/i.test(
    text,
  );
}

function chainAlreadyReflectsDecision(
  action: B2bDecisionAction,
  commitment: OnChainCommitment | null,
): boolean {
  if (!commitment) return false;
  if (action === "RECORD_PASS") {
    return (
      (commitment.state === "FINAL" || commitment.state === "SETTLED") &&
      commitment.outcome === "PASS"
    );
  }
  return (
    commitment.state === "PROVISIONAL_FAIL" ||
    commitment.state === "APPEALED" ||
    ((commitment.state === "FINAL" || commitment.state === "SETTLED") &&
      commitment.outcome === "FAIL")
  );
}

async function tryReconcileAfterSend(params: {
  row: PendingB2bDecisionRow;
  chainClient: ChainClient;
  store: B2bWorkerStore;
  attempts: number;
}): Promise<boolean> {
  try {
    const refreshed = await params.chainClient.getPermitAndCommitment(
      params.row.cohortAddress,
      params.row.learnerWallet,
    );
    if (!chainAlreadyReflectsDecision(params.row.action, refreshed.commitment)) {
      return false;
    }
    const confirmedAt =
      refreshed.commitment?.finalizedAt !== null &&
      refreshed.commitment?.finalizedAt !== undefined
        ? new Date(refreshed.commitment.finalizedAt * 1000)
        : new Date();
    await params.store.markConfirmed({
      issuerId: params.row.issuerId,
      decisionId: params.row.decisionId,
      reviewDecisionId: params.row.reviewDecisionId,
      commitmentAddress: params.row.commitmentAddress,
      txSignature: null,
      confirmedAt,
      attempts: params.attempts,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Executes a single pending B2B verifier decision against Solana while enforcing
 * program window rules, dedicated lease isolation, per-decision retry budgets,
 * send-owned crash-recovery reconciliation, and partner-safe error codes.
 */
export async function processPendingB2bDecision(params: {
  row: PendingB2bDecisionRow;
  chainClient: ChainClient;
  store: B2bWorkerStore;
  verifierWallet: string | null;
  sender: B2bChainDecisionSender | null;
  cycleNow?: Date;
  leaseSeconds?: number;
  maxTotalAttempts?: number;
  retryOptions?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
  };
}): Promise<B2bExecutionResult> {
  const { row, chainClient, store } = params;
  const cycleNow = params.cycleNow ?? new Date();
  const maxTotalAttempts = Math.max(
    1,
    params.maxTotalAttempts ?? DEFAULT_B2B_MAX_TOTAL_ATTEMPTS,
  );

  // Per-decision backoff check (never shared across distinct decisions on a commitment).
  if (row.attemptCount > 0 && row.lastAttemptAt !== null) {
    const decisionJob = {
      status: "FAILED",
      attempts: row.attemptCount,
      updatedAt: row.lastAttemptAt,
    };
    if (!shouldAttemptJobNow(decisionJob, cycleNow)) {
      return { outcome: "BACKOFF", reviewDecisionId: row.reviewDecisionId };
    }
  }

  let cohort: OnChainCohortState | null;
  let commitment: OnChainCommitment | null;
  let chainNow: number;
  try {
    const [fetchedCohort, permitAndCommitment, fetchedChainNow] = await Promise.all([
      chainClient.getCohort(row.cohortAddress),
      chainClient.getPermitAndCommitment(row.cohortAddress, row.learnerWallet),
      chainClient.getChainUnixTime(),
    ]);
    cohort = fetchedCohort;
    commitment = permitAndCommitment.commitment;
    chainNow = fetchedChainNow;
  } catch {
    return { outcome: "RPC_UNAVAILABLE", reviewDecisionId: row.reviewDecisionId };
  }

  // 1. Crash recovery: only reconcile rows that this worker previously attempted to send.
  if (row.sendAttemptedAt !== null && chainAlreadyReflectsDecision(row.action, commitment)) {
    const confirmedAt =
      commitment?.finalizedAt !== null && commitment?.finalizedAt !== undefined
        ? new Date(commitment.finalizedAt * 1000)
        : cycleNow;
    await store.markConfirmed({
      issuerId: row.issuerId,
      decisionId: row.decisionId,
      reviewDecisionId: row.reviewDecisionId,
      commitmentAddress: row.commitmentAddress,
      txSignature: null,
      confirmedAt,
      attempts: 1,
    });
    return { outcome: "RECONCILED_CONFIRMED", reviewDecisionId: row.reviewDecisionId };
  }

  // 2. Commitment missing or no longer ACTIVE -> terminal COMMITMENT_NOT_ACTIVE.
  if (
    !cohort ||
    !commitment ||
    commitment.address !== row.commitmentAddress ||
    commitment.state !== "ACTIVE"
  ) {
    const errorMessage =
      "Commitment is no longer active on-chain and cannot accept a verifier decision.";
    await store.markFailed({
      issuerId: row.issuerId,
      decisionId: row.decisionId,
      reviewDecisionId: row.reviewDecisionId,
      commitmentAddress: row.commitmentAddress,
      errorCode: "COMMITMENT_NOT_ACTIVE",
      errorMessage,
      attempts: 1,
    });
    return {
      outcome: "FAILED",
      reviewDecisionId: row.reviewDecisionId,
      errorCode: "COMMITMENT_NOT_ACTIVE",
      errorMessage,
    };
  }

  // 3. Review deadline reached -> terminal REVIEW_WINDOW_EXPIRED (learner gets timeout refund).
  if (chainNow >= commitment.reviewDueAt) {
    const errorMessage =
      "Commitment review window expired before the verifier decision could be executed.";
    await store.markFailed({
      issuerId: row.issuerId,
      decisionId: row.decisionId,
      reviewDecisionId: row.reviewDecisionId,
      commitmentAddress: row.commitmentAddress,
      errorCode: "REVIEW_WINDOW_EXPIRED",
      errorMessage,
      attempts: 1,
    });
    return {
      outcome: "FAILED",
      reviewDecisionId: row.reviewDecisionId,
      errorCode: "REVIEW_WINDOW_EXPIRED",
      errorMessage,
    };
  }

  // 4. PROVISIONAL_FAIL arriving before cutoff must wait in PENDING until cutoff passes.
  if (row.action === "RECORD_PROVISIONAL_FAIL" && chainNow < commitment.cutoffAt) {
    return { outcome: "WAITING_FOR_CUTOFF", reviewDecisionId: row.reviewDecisionId };
  }

  // 5. Require configured verifier signer matching policy.verifier.
  //    If this worker holds a different cohort's verifier key, leave PENDING for the right worker.
  if (!params.verifierWallet || !params.sender) {
    return { outcome: "NO_VERIFIER_CONFIGURED", reviewDecisionId: row.reviewDecisionId };
  }
  if (params.verifierWallet !== cohort.verifier) {
    return { outcome: "VERIFIER_MISMATCH_SKIPPED", reviewDecisionId: row.reviewDecisionId };
  }

  // 6. Claim dedicated lease atomically so concurrent workers never overlap mid-send.
  const claim = await store.claimPendingDecision(row.reviewDecisionId, params.leaseSeconds);
  if (!claim) {
    return { outcome: "LOCKED_BY_OTHER_WORKER", reviewDecisionId: row.reviewDecisionId };
  }

  const activeCohort = cohort;
  const activeCommitment = commitment;
  const activeSender = params.sender;

  // Record send ownership before transmitting so crash recovery can distinguish our tx
  // from an unrelated operator decision.
  await store.markSendAttempted({
    reviewDecisionId: row.reviewDecisionId,
    claimToken: claim.claimToken,
    attemptedAt: new Date(),
  });

  try {
    const { value: txOutcome, attempts } = await executeWithRetry<
      | { kind: "OK"; txSignature: string }
      | { kind: "DETERMINISTIC_ERROR"; error: unknown }
    >(
      async () => {
        try {
          const txSignature =
            row.action === "RECORD_PASS"
              ? await activeSender.sendRecordPass({
                  cohort: activeCohort,
                  commitment: activeCommitment,
                  evaluatedAtSec: row.evaluatedAtSec,
                })
              : await activeSender.sendRecordProvisionalFail({
                  cohort: activeCohort,
                  commitment: activeCommitment,
                });
          return { kind: "OK", txSignature };
        } catch (error) {
          if (isDeterministicChainRejection(error)) {
            return { kind: "DETERMINISTIC_ERROR", error };
          }
          throw error;
        }
      },
      {
        maxAttempts: params.retryOptions?.maxAttempts ?? 3,
        baseDelayMs: params.retryOptions?.baseDelayMs,
        maxDelayMs: params.retryOptions?.maxDelayMs,
        sleep: params.retryOptions?.sleep,
      },
    );

    if (txOutcome.kind === "DETERMINISTIC_ERROR") {
      // Re-read chain before marking CHAIN_REJECTED: an earlier attempt may have landed
      // before timing out, causing the retry to be rejected as no longer ACTIVE.
      if (await tryReconcileAfterSend({ row, chainClient, store, attempts })) {
        return { outcome: "RECONCILED_CONFIRMED", reviewDecisionId: row.reviewDecisionId };
      }

      const errorMessage = "On-chain verifier instruction was rejected by the Lock-In program.";
      await store.markFailed({
        issuerId: row.issuerId,
        decisionId: row.decisionId,
        reviewDecisionId: row.reviewDecisionId,
        commitmentAddress: row.commitmentAddress,
        errorCode: "CHAIN_REJECTED",
        errorMessage,
        attempts,
        claimToken: claim.claimToken,
      });
      return {
        outcome: "FAILED",
        reviewDecisionId: row.reviewDecisionId,
        errorCode: "CHAIN_REJECTED",
        errorMessage,
      };
    }

    await store.markConfirmed({
      issuerId: row.issuerId,
      decisionId: row.decisionId,
      reviewDecisionId: row.reviewDecisionId,
      commitmentAddress: row.commitmentAddress,
      txSignature: txOutcome.txSignature,
      confirmedAt: new Date(),
      attempts,
    });

    return {
      outcome: "CONFIRMED",
      reviewDecisionId: row.reviewDecisionId,
      txSignature: txOutcome.txSignature,
      attempts,
    };
  } catch (error) {
    const attempts = error instanceof RetryExhaustedError ? error.attempts : 1;

    // Re-read chain once in case the transaction landed right before a timeout.
    if (await tryReconcileAfterSend({ row, chainClient, store, attempts })) {
      return { outcome: "RECONCILED_CONFIRMED", reviewDecisionId: row.reviewDecisionId };
    }

    const totalAttempts = row.attemptCount + attempts;
    if (totalAttempts >= maxTotalAttempts) {
      const errorMessage =
        "Verifier transaction could not be confirmed after maximum retry attempts.";
      await store.markFailed({
        issuerId: row.issuerId,
        decisionId: row.decisionId,
        reviewDecisionId: row.reviewDecisionId,
        commitmentAddress: row.commitmentAddress,
        errorCode: "RETRY_EXHAUSTED",
        errorMessage,
        attempts,
        claimToken: claim.claimToken,
      });
      return {
        outcome: "FAILED",
        reviewDecisionId: row.reviewDecisionId,
        errorCode: "RETRY_EXHAUSTED",
        errorMessage,
      };
    }

    await store.recordRetryBackoff({
      issuerId: row.issuerId,
      decisionId: row.decisionId,
      reviewDecisionId: row.reviewDecisionId,
      commitmentAddress: row.commitmentAddress,
      errorMessage: "Transient RPC failure while submitting verifier transaction.",
      attempts,
      claimToken: claim.claimToken,
    });
    return {
      outcome: "RETRY_SCHEDULED",
      reviewDecisionId: row.reviewDecisionId,
      attempts,
    };
  }
}

export interface B2bWorkerCycleSummary {
  processed: number;
  confirmed: number;
  reconciled: number;
  waitingForCutoff: number;
  failed: number;
  retryScheduled: number;
  skipped: number;
}

export async function runB2bWorkerCycle(params: {
  cohortAddresses?: readonly string[];
  chainClient: ChainClient;
  store: B2bWorkerStore;
  verifierWallet: string | null;
  sender: B2bChainDecisionSender | null;
  cycleNow?: Date;
  leaseSeconds?: number;
  maxTotalAttempts?: number;
  retryOptions?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
  };
}): Promise<B2bWorkerCycleSummary> {
  const pendingRows = await params.store.listPendingDecisions(params.cohortAddresses);
  const summary: B2bWorkerCycleSummary = {
    processed: pendingRows.length,
    confirmed: 0,
    reconciled: 0,
    waitingForCutoff: 0,
    failed: 0,
    retryScheduled: 0,
    skipped: 0,
  };

  for (const row of pendingRows) {
    const result = await processPendingB2bDecision({
      row,
      chainClient: params.chainClient,
      store: params.store,
      verifierWallet: params.verifierWallet,
      sender: params.sender,
      cycleNow: params.cycleNow,
      leaseSeconds: params.leaseSeconds,
      maxTotalAttempts: params.maxTotalAttempts,
      retryOptions: params.retryOptions,
    });

    switch (result.outcome) {
      case "CONFIRMED":
        summary.confirmed += 1;
        break;
      case "RECONCILED_CONFIRMED":
        summary.reconciled += 1;
        break;
      case "WAITING_FOR_CUTOFF":
        summary.waitingForCutoff += 1;
        break;
      case "FAILED":
        summary.failed += 1;
        break;
      case "RETRY_SCHEDULED":
        summary.retryScheduled += 1;
        break;
      default:
        summary.skipped += 1;
        break;
    }
  }

  return summary;
}
