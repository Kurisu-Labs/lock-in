import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { Pool } from "pg";
import {
  type B2bAttestationDecisionResponse,
  type B2bAttestationPayload,
  type B2bAttestationStatusResponse,
  type B2bExecutionErrorCode,
  MAX_ATTESTATION_TTL_SECONDS,
  MAX_ISSUED_AT_SKEW_SECONDS,
  hashB2bAttestation,
  isValidB2bIssuerId,
  isValidB2bUuid,
  parseB2bAttestationRequest,
  parseRfc3339Seconds,
  verifyB2bAttestationSignature,
} from "../b2b/attestation";
import { PostgresB2bIssuerRegistry } from "./b2b-issuer-store";
import { getServerConfig } from "./config";
import { toRfc3339Seconds } from "./crypto";
import { getDbPool } from "./db";
import { type ApiErrorCode, apiError, apiJson } from "./http";
import { buildApprovedCohortMappings } from "./pass-proof";
import { type ChainClient, ChainUnavailableError, SolanaChainClient } from "./solana";

if (typeof window !== "undefined") {
  throw new Error(
    "apps/web/lib/server/b2b-verifier.ts is server-only and must never be imported in browser code.",
  );
}

export type B2bIssuerStatus = "ACTIVE" | "REVOKED";

export interface B2bIssuerRecord {
  issuerId: string;
  label: string;
  publicKey: string;
  status: B2bIssuerStatus;
  revokedAt: string | null;
  allowedClusters: readonly ("devnet" | "localnet")[];
  allowedCohortAddresses: readonly string[];
  allowedCourseIds: readonly string[];
  allowedPolicyVersions: readonly ("v1" | "v2")[];
  /** Ed25519 keys allowed to sign in to the Protocol console. Never used to sign attestations. */
  consoleKeys?: readonly string[];
  /** SHA-256 hex hash of the partner's per-issuer API key configured in Console Setup. */
  apiKeyHash?: string | null;
}

export interface B2bIssuerRegistry {
  getIssuer(issuerId: string): B2bIssuerRecord | null | Promise<B2bIssuerRecord | null>;
}

export class MemoryB2bIssuerRegistry implements B2bIssuerRegistry {
  private readonly issuers = new Map<string, B2bIssuerRecord>();

  constructor(records: readonly B2bIssuerRecord[]) {
    for (const record of records) {
      this.issuers.set(record.issuerId, record);
    }
  }

  getIssuer(issuerId: string): B2bIssuerRecord | null {
    return this.issuers.get(issuerId) ?? null;
  }

  listIssuers(): B2bIssuerRecord[] {
    return [...this.issuers.values()];
  }
}

export function parseB2bIssuerRegistryFromEnv(
  rawJson: string | undefined,
): MemoryB2bIssuerRegistry {
  if (!rawJson || rawJson.trim().length === 0) {
    return new MemoryB2bIssuerRegistry([]);
  }
  const parsed = JSON.parse(rawJson) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error("LOCKIN_B2B_ISSUER_REGISTRY_JSON must be a JSON array.");
  }
  return new MemoryB2bIssuerRegistry(parsed as B2bIssuerRecord[]);
}

export type B2bDecisionAction = "RECORD_PASS" | "RECORD_PROVISIONAL_FAIL";

export interface B2bStoredAttestationRecord {
  issuerId: string;
  decisionId: string;
  canonicalHash: string;
  reviewDecisionId: string;
  commitmentAddress: string;
  outcome: B2bAttestationPayload["outcome"];
  action: B2bDecisionAction;
  txStatus: "PENDING" | "CONFIRMED" | "FAILED";
  txSignature: string | null;
  recordedAt: string;
}

export type B2bReserveResult =
  | {
      kind: "RESERVED";
      reviewDecisionId: string;
      recordedAt: string;
    }
  | {
      kind: "REPLAYED";
      record: B2bStoredAttestationRecord;
    }
  | {
      kind: "ATTESTATION_CONFLICT";
    }
  | {
      kind: "COMMITMENT_ALREADY_DECIDED";
    };

export interface B2bAttestationStore {
  findAttestation(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bStoredAttestationRecord | null>;
  getAttestationStatus(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bAttestationStatusResponse | null>;
  reserveDecisionAndAttestation(params: {
    attestation: B2bAttestationPayload;
    signature: string;
    canonicalHash: string;
    action: B2bDecisionAction;
    verifierWallet: string;
    recordedAt: Date;
  }): Promise<B2bReserveResult>;
  confirmDecision(params: {
    reviewDecisionId: string;
    commitmentAddress: string;
    action: B2bDecisionAction;
    txStatus: "PENDING" | "CONFIRMED";
    txSignature: string | null;
  }): Promise<void>;
  releaseFailedReservation(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    action: B2bDecisionAction;
    errorMessage: string;
  }): Promise<void>;
}

export interface MemoryReviewDecisionEntry {
  id: string;
  commitmentAddress: string;
  cohortId: string;
  wallet: string;
  action: B2bDecisionAction | "RESOLVE_APPEAL" | "CANCEL_INCIDENT";
  outcome: "PASS" | "FAIL" | "CANCELLED";
  reason: string;
  reviewerWallet: string;
  rubricVersion: string;
  txStatus: "PENDING" | "CONFIRMED" | "FAILED";
  txSignature: string | null;
  createdAt: string;
}

export class MemoryB2bAttestationStore implements B2bAttestationStore {
  private readonly attestations = new Map<string, B2bAttestationStatusResponse>();
  readonly reviewDecisions: MemoryReviewDecisionEntry[] = [];

  private key(issuerId: string, decisionId: string): string {
    return `${issuerId}:${decisionId}`;
  }

  getAttestationCount(): number {
    return this.attestations.size;
  }

  seedReviewDecision(entry: MemoryReviewDecisionEntry): void {
    this.reviewDecisions.push(entry);
  }

  private toStoredRecord(entry: B2bAttestationStatusResponse): B2bStoredAttestationRecord {
    return {
      issuerId: entry.issuerId,
      decisionId: entry.decisionId,
      canonicalHash: entry.canonicalHash,
      reviewDecisionId: entry.reviewDecisionId,
      commitmentAddress: entry.commitmentAddress,
      outcome: entry.outcome,
      action: entry.action,
      txStatus: entry.txStatus,
      txSignature: entry.txSignature,
      recordedAt: entry.recordedAt,
    };
  }

  async findAttestation(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bStoredAttestationRecord | null> {
    const entry = this.attestations.get(this.key(issuerId, decisionId));
    return entry ? this.toStoredRecord(entry) : null;
  }

  async getAttestationStatus(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bAttestationStatusResponse | null> {
    const entry = this.attestations.get(this.key(issuerId, decisionId));
    return entry ? { ...entry } : null;
  }

  setExecutionStatus(params: {
    issuerId: string;
    decisionId: string;
    txStatus: "CONFIRMED" | "FAILED";
    txSignature: string | null;
    confirmedAt: string | null;
    updatedAt: string;
    errorCode: B2bExecutionErrorCode | null;
    errorMessage: string | null;
  }): void {
    const entry = this.attestations.get(this.key(params.issuerId, params.decisionId));
    if (!entry) return;
    entry.txStatus = params.txStatus;
    entry.txSignature = params.txSignature;
    entry.confirmedAt = params.txStatus === "CONFIRMED" ? params.confirmedAt : null;
    entry.updatedAt = params.updatedAt;
    entry.errorCode = params.txStatus === "FAILED" ? params.errorCode : null;
    entry.errorMessage = params.txStatus === "FAILED" ? params.errorMessage : null;
    const decision = this.reviewDecisions.find((d) => d.id === entry.reviewDecisionId);
    if (decision) {
      decision.txStatus = params.txStatus;
      decision.txSignature = params.txSignature;
    }
  }

  async reserveDecisionAndAttestation(params: {
    attestation: B2bAttestationPayload;
    signature: string;
    canonicalHash: string;
    action: B2bDecisionAction;
    verifierWallet: string;
    recordedAt: Date;
  }): Promise<B2bReserveResult> {
    const existing = this.attestations.get(
      this.key(params.attestation.issuerId, params.attestation.decisionId),
    );
    if (existing) {
      if (existing.canonicalHash === params.canonicalHash) {
        return { kind: "REPLAYED", record: this.toStoredRecord(existing) };
      }
      return { kind: "ATTESTATION_CONFLICT" };
    }

    const blockingDecision = this.reviewDecisions.find(
      (entry) =>
        entry.commitmentAddress === params.attestation.commitmentAddress &&
        (entry.txStatus === "PENDING" || entry.txStatus === "CONFIRMED"),
    );
    if (blockingDecision) {
      return { kind: "COMMITMENT_ALREADY_DECIDED" };
    }

    const reviewDecisionId = randomUUID();
    const recordedAt = toRfc3339Seconds(params.recordedAt);
    const outcome = params.attestation.outcome === "PASS" ? "PASS" : "FAIL";

    this.reviewDecisions.push({
      id: reviewDecisionId,
      commitmentAddress: params.attestation.commitmentAddress,
      cohortId: params.attestation.cohortId,
      wallet: params.attestation.learnerWallet,
      action: params.action,
      outcome,
      reason: `[b2b:${params.attestation.issuerId}] ${params.attestation.reason}`,
      reviewerWallet: params.verifierWallet,
      rubricVersion: params.attestation.rubricVersion,
      txStatus: "PENDING",
      txSignature: null,
      createdAt: recordedAt,
    });

    this.attestations.set(this.key(params.attestation.issuerId, params.attestation.decisionId), {
      issuerId: params.attestation.issuerId,
      decisionId: params.attestation.decisionId,
      reviewDecisionId,
      commitmentAddress: params.attestation.commitmentAddress,
      cohortAddress: params.attestation.cohortAddress,
      cohortId: params.attestation.cohortId,
      courseId: params.attestation.courseId,
      learnerWallet: params.attestation.learnerWallet,
      policyVersion: params.attestation.policyVersion,
      outcome: params.attestation.outcome,
      action: params.action,
      reason: params.attestation.reason,
      txStatus: "PENDING",
      txSignature: null,
      errorCode: null,
      errorMessage: null,
      canonicalHash: params.canonicalHash,
      evaluatedAt: params.attestation.evaluatedAt,
      recordedAt,
      confirmedAt: null,
      updatedAt: recordedAt,
    });

    return { kind: "RESERVED", reviewDecisionId, recordedAt };
  }

  async confirmDecision(params: {
    reviewDecisionId: string;
    commitmentAddress: string;
    action: B2bDecisionAction;
    txStatus: "PENDING" | "CONFIRMED";
    txSignature: string | null;
  }): Promise<void> {
    const decision = this.reviewDecisions.find((entry) => entry.id === params.reviewDecisionId);
    if (decision) {
      decision.txStatus = params.txStatus;
      decision.txSignature = params.txSignature;
    }
    const nowIso = toRfc3339Seconds(new Date());
    for (const stored of this.attestations.values()) {
      if (stored.reviewDecisionId === params.reviewDecisionId) {
        stored.txStatus = params.txStatus;
        stored.txSignature = params.txSignature;
        if (params.txStatus === "CONFIRMED") {
          stored.confirmedAt = stored.confirmedAt ?? nowIso;
          stored.updatedAt = nowIso;
          stored.errorCode = null;
          stored.errorMessage = null;
        }
      }
    }
  }

  async releaseFailedReservation(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
  }): Promise<void> {
    const decision = this.reviewDecisions.find((entry) => entry.id === params.reviewDecisionId);
    if (decision && decision.txStatus === "PENDING") {
      decision.txStatus = "FAILED";
    }
    const existing = this.attestations.get(this.key(params.issuerId, params.decisionId));
    if (existing && existing.reviewDecisionId === params.reviewDecisionId && existing.txStatus === "PENDING") {
      this.attestations.delete(this.key(params.issuerId, params.decisionId));
    }
  }
}

export class PostgresB2bAttestationStore implements B2bAttestationStore {
  constructor(private readonly pool: Pool) {}

  async findAttestation(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bStoredAttestationRecord | null> {
    const result = await this.pool.query<{
      issuer_id: string;
      decision_id: string;
      payload_hash: string;
      review_decision_id: string;
      commitment_address: string;
      outcome: B2bAttestationPayload["outcome"];
      action: B2bDecisionAction;
      tx_status: "PENDING" | "CONFIRMED" | "FAILED";
      tx_signature: string | null;
      created_at: Date | string;
    }>(
      `
      SELECT
        a.issuer_id,
        a.decision_id,
        a.payload_hash,
        a.review_decision_id,
        a.commitment_address,
        a.outcome,
        rd.action,
        rd.tx_status,
        rd.tx_signature,
        a.created_at
      FROM b2b_attestations AS a
      JOIN review_decisions AS rd ON rd.id = a.review_decision_id
      WHERE a.issuer_id = $1 AND a.decision_id = $2
      LIMIT 1
      `,
      [issuerId, decisionId],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      issuerId: row.issuer_id,
      decisionId: row.decision_id,
      canonicalHash: row.payload_hash,
      reviewDecisionId: row.review_decision_id,
      commitmentAddress: row.commitment_address,
      outcome: row.outcome,
      action: row.action,
      txStatus: row.tx_status,
      txSignature: row.tx_signature,
      recordedAt: toRfc3339Seconds(new Date(row.created_at)),
    };
  }

  async getAttestationStatus(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bAttestationStatusResponse | null> {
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
      outcome: B2bAttestationPayload["outcome"];
      action: B2bDecisionAction;
      reason: string;
      tx_status: "PENDING" | "CONFIRMED" | "FAILED";
      tx_signature: string | null;
      error_code: B2bExecutionErrorCode | null;
      error_message: string | null;
      payload_hash: string;
      evaluated_at: Date | string;
      created_at: Date | string;
      confirmed_at: Date | string | null;
      updated_at: Date | string;
    }>(
      `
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
        rd.tx_status,
        rd.tx_signature,
        a.error_code,
        a.error_message,
        a.payload_hash,
        a.evaluated_at,
        a.created_at,
        a.confirmed_at,
        COALESCE(rd.updated_at, rd.created_at) AS updated_at
      FROM b2b_attestations AS a
      JOIN review_decisions AS rd ON rd.id = a.review_decision_id
      WHERE a.issuer_id = $1 AND a.decision_id = $2
      LIMIT 1
      `,
      [issuerId, decisionId],
    );

    const row = result.rows[0];
    if (!row) return null;

    const updatedAt = toRfc3339Seconds(new Date(row.updated_at));
    const confirmedAt =
      row.tx_status === "CONFIRMED"
        ? toRfc3339Seconds(new Date(row.confirmed_at ?? row.updated_at))
        : null;

    return {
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
      txStatus: row.tx_status,
      txSignature: row.tx_signature,
      errorCode: row.tx_status === "FAILED" ? row.error_code : null,
      errorMessage: row.tx_status === "FAILED" ? row.error_message : null,
      canonicalHash: row.payload_hash,
      evaluatedAt: toRfc3339Seconds(new Date(row.evaluated_at)),
      recordedAt: toRfc3339Seconds(new Date(row.created_at)),
      confirmedAt,
      updatedAt,
    };
  }

  async reserveDecisionAndAttestation(params: {
    attestation: B2bAttestationPayload;
    signature: string;
    canonicalHash: string;
    action: B2bDecisionAction;
    verifierWallet: string;
    recordedAt: Date;
  }): Promise<B2bReserveResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [
        `lockin:b2b_commitment:${params.attestation.commitmentAddress}`,
      ]);
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [
        `lockin:b2b_decision:${params.attestation.issuerId}:${params.attestation.decisionId}`,
      ]);

      const existingRes = await client.query<{
        issuer_id: string;
        decision_id: string;
        payload_hash: string;
        review_decision_id: string;
        commitment_address: string;
        outcome: B2bAttestationPayload["outcome"];
        action: B2bDecisionAction;
        tx_status: "PENDING" | "CONFIRMED" | "FAILED";
        tx_signature: string | null;
        created_at: Date | string;
      }>(
        `
        SELECT
          a.issuer_id,
          a.decision_id,
          a.payload_hash,
          a.review_decision_id,
          a.commitment_address,
          a.outcome,
          rd.action,
          rd.tx_status,
          rd.tx_signature,
          a.created_at
        FROM b2b_attestations AS a
        JOIN review_decisions AS rd ON rd.id = a.review_decision_id
        WHERE a.issuer_id = $1 AND a.decision_id = $2
        FOR UPDATE
        `,
        [params.attestation.issuerId, params.attestation.decisionId],
      );

      const existing = existingRes.rows[0];
      if (existing) {
        await client.query("COMMIT");
        if (existing.payload_hash === params.canonicalHash) {
          return {
            kind: "REPLAYED",
            record: {
              issuerId: existing.issuer_id,
              decisionId: existing.decision_id,
              canonicalHash: existing.payload_hash,
              reviewDecisionId: existing.review_decision_id,
              commitmentAddress: existing.commitment_address,
              outcome: existing.outcome,
              action: existing.action,
              txStatus: existing.tx_status,
              txSignature: existing.tx_signature,
              recordedAt: toRfc3339Seconds(new Date(existing.created_at)),
            },
          };
        }
        return { kind: "ATTESTATION_CONFLICT" };
      }

      const activeDecisionRes = await client.query<{ id: string }>(
        `
        SELECT id
        FROM review_decisions
        WHERE commitment_address = $1
          AND action <> 'MARK_RETAKE'
          AND tx_status IN ('PENDING', 'CONFIRMED')
        LIMIT 1
        FOR UPDATE
        `,
        [params.attestation.commitmentAddress],
      );
      if (activeDecisionRes.rows[0]) {
        await client.query("COMMIT");
        return { kind: "COMMITMENT_ALREADY_DECIDED" };
      }

      const reviewDecisionId = randomUUID();
      const recordedAt = toRfc3339Seconds(params.recordedAt);
      const outcome = params.attestation.outcome === "PASS" ? "PASS" : "FAIL";
      const reason = `[b2b:${params.attestation.issuerId}] ${params.attestation.reason}`;

      await client.query(
        `
        INSERT INTO review_decisions (
          id, commitment_address, cohort_id, wallet, submission_id,
          action, outcome, reason, reviewer_wallet, rubric_version, tx_status, updated_at
        )
        VALUES ($1, $2, $3, $4, NULL, $5, $6, $7, $8, $9, 'PENDING', $10)
        `,
        [
          reviewDecisionId,
          params.attestation.commitmentAddress,
          params.attestation.cohortId,
          params.attestation.learnerWallet,
          params.action,
          outcome,
          reason,
          params.verifierWallet,
          params.attestation.rubricVersion,
          recordedAt,
        ],
      );

      await client.query(
        `
        INSERT INTO b2b_attestations (
          issuer_id, decision_id, payload_hash, commitment_address, cohort_address,
          cohort_id, course_id, policy_version, rubric_version, learner_wallet,
          outcome, reason, evaluated_at, issued_at, expires_at, signature_base64,
          review_decision_id, created_at
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, $16,
          $17, $18
        )
        `,
        [
          params.attestation.issuerId,
          params.attestation.decisionId,
          params.canonicalHash,
          params.attestation.commitmentAddress,
          params.attestation.cohortAddress,
          params.attestation.cohortId,
          params.attestation.courseId,
          params.attestation.policyVersion,
          params.attestation.rubricVersion,
          params.attestation.learnerWallet,
          params.attestation.outcome,
          params.attestation.reason,
          params.attestation.evaluatedAt,
          params.attestation.issuedAt,
          params.attestation.expiresAt,
          params.signature,
          reviewDecisionId,
          recordedAt,
        ],
      );

      await client.query("COMMIT");
      return { kind: "RESERVED", reviewDecisionId, recordedAt };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if ((error as { code?: string }).code === "23505") {
        return { kind: "COMMITMENT_ALREADY_DECIDED" };
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async confirmDecision(params: {
    reviewDecisionId: string;
    commitmentAddress: string;
    action: B2bDecisionAction;
    txStatus: "PENDING" | "CONFIRMED";
    txSignature: string | null;
  }): Promise<void> {
    if (params.txStatus === "CONFIRMED") {
      await this.pool.query(
        `
        UPDATE review_decisions
        SET tx_status = 'CONFIRMED',
            tx_signature = COALESCE($2::text, tx_signature),
            updated_at = clock_timestamp()
        WHERE id = $1
        `,
        [params.reviewDecisionId, params.txSignature],
      );

      await this.pool.query(
        `
        UPDATE b2b_attestations
        SET confirmed_at = COALESCE(confirmed_at, clock_timestamp()),
            error_code = NULL,
            error_message = NULL
        WHERE review_decision_id = $1
        `,
        [params.reviewDecisionId],
      );

      if (params.action === "RECORD_PASS") {
        await this.pool.query(
          `
          INSERT INTO settlement_jobs (id, commitment_address, job_type, status, attempts, tx_signature, last_error, updated_at)
          VALUES ($1, $2, 'RECORD_PASS', 'CONFIRMED', 1, $3, NULL, clock_timestamp())
          ON CONFLICT (commitment_address, job_type) DO UPDATE SET
            status = 'CONFIRMED',
            attempts = settlement_jobs.attempts + 1,
            tx_signature = COALESCE(EXCLUDED.tx_signature, settlement_jobs.tx_signature),
            last_error = NULL,
            updated_at = clock_timestamp()
          `,
          [randomUUID(), params.commitmentAddress, params.txSignature],
        );
      }
    }
  }

  async releaseFailedReservation(params: {
    issuerId: string;
    decisionId: string;
    reviewDecisionId: string;
    commitmentAddress: string;
    action: B2bDecisionAction;
    errorMessage: string;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query<{ id: string }>(
        `
        UPDATE review_decisions
        SET tx_status = 'FAILED',
            updated_at = clock_timestamp()
        WHERE id = $1 AND tx_status = 'PENDING'
        RETURNING id
        `,
        [params.reviewDecisionId],
      );
      if (updated.rows[0]) {
        await client.query(
          `
          DELETE FROM b2b_attestations
          WHERE issuer_id = $1 AND decision_id = $2 AND review_decision_id = $3
          `,
          [params.issuerId, params.decisionId, params.reviewDecisionId],
        );
        await this.pool.query(
        `
        UPDATE b2b_attestations
        SET confirmed_at = COALESCE(confirmed_at, clock_timestamp()),
            error_code = NULL,
            error_message = NULL
        WHERE review_decision_id = $1
        `,
        [params.reviewDecisionId],
      );

      if (params.action === "RECORD_PASS") {
          await client.query(
            `
            INSERT INTO settlement_jobs (id, commitment_address, job_type, status, attempts, tx_signature, last_error, updated_at)
            VALUES ($1, $2, 'RECORD_PASS', 'FAILED', 1, NULL, $3, clock_timestamp())
            ON CONFLICT (commitment_address, job_type) DO UPDATE SET
              status = 'FAILED',
              attempts = settlement_jobs.attempts + 1,
              last_error = EXCLUDED.last_error,
              updated_at = clock_timestamp()
            WHERE settlement_jobs.status <> 'CONFIRMED'
            `,
            [randomUUID(), params.commitmentAddress, params.errorMessage],
          );
        }
      }
      await client.query("COMMIT");
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
    } finally {
      client.release();
    }
  }
}

export interface B2bVerifierExecutor {
  verifierWallet: string;
  executeDecision(input: {
    attestation: B2bAttestationPayload;
    action: B2bDecisionAction;
    reviewDecisionId: string;
    evaluatedAtSec: number;
  }): Promise<{ txStatus: "PENDING" | "CONFIRMED"; txSignature: string | null }>;
}

export interface B2bVerifierDeps {
  cluster: "devnet" | "localnet";
  issuerRegistry: B2bIssuerRegistry;
  chainClient: ChainClient;
  store: B2bAttestationStore;
  executor: B2bVerifierExecutor;
  resolveApprovedCourseIdForCohort: (cohortAddress: string) => string | null;
  now?: () => Date;
}

export type B2bVerificationOutcome =
  | {
      ok: true;
      status: 200 | 201;
      body: B2bAttestationDecisionResponse;
    }
  | {
      ok: false;
      status: 400 | 401 | 403 | 409 | 422 | 503;
      code: ApiErrorCode;
      message: string;
    };

function buildReplayResponse(
  record: B2bStoredAttestationRecord & { txStatus: "PENDING" | "CONFIRMED" },
): B2bAttestationDecisionResponse {
  return {
    status: "REPLAYED",
    replayed: true,
    decisionId: record.decisionId,
    reviewDecisionId: record.reviewDecisionId,
    issuerId: record.issuerId,
    commitmentAddress: record.commitmentAddress,
    outcome: record.outcome,
    action: record.action,
    txStatus: record.txStatus,
    txSignature: record.txSignature,
    canonicalHash: record.canonicalHash,
    recordedAt: record.recordedAt,
  };
}

/**
 * Validates a signed B2B attestation against the issuer registry, Ed25519 key,
 * expiry window, replay ledger, and on-chain commitment/policy state, then
 * forwards valid results into Lock-In's existing verifier pipeline.
 */
export async function verifyAndRecordB2bAttestation(
  rawBody: unknown,
  deps: B2bVerifierDeps,
): Promise<B2bVerificationOutcome> {
  const parsed = parseB2bAttestationRequest(rawBody);
  if (!parsed.ok) {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: parsed.message,
    };
  }

  const { attestation, signature } = parsed.value;

  const issuer = await deps.issuerRegistry.getIssuer(attestation.issuerId);
  if (!issuer) {
    return {
      ok: false,
      status: 403,
      code: "ISSUER_NOT_REGISTERED",
      message: "Attestation issuer is not registered.",
    };
  }
  if (issuer.status === "REVOKED") {
    return {
      ok: false,
      status: 403,
      code: "ISSUER_REVOKED",
      message: "Attestation issuer has been revoked.",
    };
  }

  if (!verifyB2bAttestationSignature(attestation, signature, issuer.publicKey)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_ATTESTATION_SIGNATURE",
      message: "Attestation Ed25519 signature failed verification.",
    };
  }

  if (attestation.cluster !== deps.cluster || !issuer.allowedClusters.includes(attestation.cluster)) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Attestation cluster does not match server cluster or issuer scope.",
    };
  }

  const nowDate = deps.now ? deps.now() : new Date();
  const nowSec = Math.floor(nowDate.getTime() / 1000);
  const issuedAtSec = parseRfc3339Seconds(attestation.issuedAt);
  const expiresAtSec = parseRfc3339Seconds(attestation.expiresAt);
  const evaluatedAtSec = parseRfc3339Seconds(attestation.evaluatedAt);

  if (issuedAtSec === null || expiresAtSec === null || evaluatedAtSec === null) {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: "Attestation timestamps must be valid UTC RFC 3339 seconds.",
    };
  }
  if (
    expiresAtSec <= issuedAtSec ||
    expiresAtSec - issuedAtSec > MAX_ATTESTATION_TTL_SECONDS ||
    issuedAtSec > nowSec + MAX_ISSUED_AT_SKEW_SECONDS ||
    nowSec >= expiresAtSec
  ) {
    return {
      ok: false,
      status: 422,
      code: "ATTESTATION_EXPIRED",
      message: "Attestation has expired.",
    };
  }

  const canonicalHash = hashB2bAttestation(attestation);

  let existingReplay: B2bStoredAttestationRecord | null;
  try {
    existingReplay = await deps.store.findAttestation(attestation.issuerId, attestation.decisionId);
  } catch {
    return {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "Attestation replay ledger is temporarily unavailable.",
    };
  }

  if (existingReplay) {
    if (existingReplay.canonicalHash === canonicalHash) {
      if (existingReplay.txStatus === "FAILED") {
        return {
          ok: false,
          status: 409,
          code: "ATTESTATION_EXECUTION_FAILED",
          message:
            "Decision ID previously failed on-chain execution. Query the status endpoint for failure details.",
        };
      }
      return {
        ok: true,
        status: 200,
        body: buildReplayResponse(
          existingReplay as B2bStoredAttestationRecord & { txStatus: "PENDING" | "CONFIRMED" },
        ),
      };
    }
    return {
      ok: false,
      status: 409,
      code: "ATTESTATION_CONFLICT",
      message: "Decision ID was already recorded with a different attestation payload.",
    };
  }

  if (
    !issuer.allowedCohortAddresses.includes(attestation.cohortAddress) ||
    !issuer.allowedCourseIds.includes(attestation.courseId) ||
    !issuer.allowedPolicyVersions.includes(attestation.policyVersion)
  ) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Attestation policy version does not match the on-chain commitment cohort policy.",
    };
  }

  const approvedCourseId = deps.resolveApprovedCourseIdForCohort(attestation.cohortAddress);
  if (!approvedCourseId || approvedCourseId !== attestation.courseId) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Attestation course does not match the approved cohort mapping.",
    };
  }

  let cohort: Awaited<ReturnType<ChainClient["getCohort"]>>;
  let commitment: Awaited<ReturnType<ChainClient["getPermitAndCommitment"]>>["commitment"];
  let chainNow: number;
  try {
    const [fetchedCohort, permitAndCommitment, fetchedChainNow] = await Promise.all([
      deps.chainClient.getCohort(attestation.cohortAddress),
      deps.chainClient.getPermitAndCommitment(
        attestation.cohortAddress,
        attestation.learnerWallet,
      ),
      deps.chainClient.getChainUnixTime(),
    ]);
    cohort = fetchedCohort;
    commitment = permitAndCommitment.commitment;
    chainNow = fetchedChainNow;
  } catch (error) {
    if (error instanceof ChainUnavailableError || error instanceof Error) {
      return {
        ok: false,
        status: 503,
        code: "TEMPORARILY_UNAVAILABLE",
        message: "On-chain commitment state is temporarily unavailable.",
      };
    }
    return {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "On-chain commitment state is temporarily unavailable.",
    };
  }

  if (!cohort) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Cohort policy account could not be found on chain.",
    };
  }

  const cohortPolicyVersion = cohort.policyVersion ?? "v1";
  if (
    cohort.cohortId !== attestation.cohortId ||
    cohortPolicyVersion !== attestation.policyVersion ||
    cohort.rubricVersion !== attestation.rubricVersion
  ) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Attestation policy version does not match the on-chain commitment cohort policy.",
    };
  }

  if (!commitment || commitment.address !== attestation.commitmentAddress) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Attestation commitment does not match the learner's on-chain commitment.",
    };
  }

  if (
    commitment.policyAddress !== attestation.cohortAddress ||
    commitment.learner !== attestation.learnerWallet
  ) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Attestation commitment scope does not match on-chain commitment bindings.",
    };
  }

  if (commitment.state !== "ACTIVE") {
    return {
      ok: false,
      status: 409,
      code: "COMMITMENT_NOT_ACTIVE",
      message: `Commitment is in state ${commitment.state} and cannot accept a new verifier decision.`,
    };
  }

  if (chainNow >= commitment.reviewDueAt) {
    return {
      ok: false,
      status: 409,
      code: "COMMITMENT_NOT_ACTIVE",
      message: "Commitment review window has already closed.",
    };
  }

  if (evaluatedAtSec < commitment.lockedAt || evaluatedAtSec > chainNow) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "Attestation evaluatedAt falls outside the commitment activity window.",
    };
  }

  if (attestation.outcome === "PASS" && evaluatedAtSec >= commitment.cutoffAt) {
    return {
      ok: false,
      status: 422,
      code: "POLICY_MISMATCH",
      message: "PASS attestation evaluatedAt must be strictly before the commitment cutoff.",
    };
  }

  const action: B2bDecisionAction =
    attestation.outcome === "PASS" ? "RECORD_PASS" : "RECORD_PROVISIONAL_FAIL";

  let reservation: B2bReserveResult;
  try {
    reservation = await deps.store.reserveDecisionAndAttestation({
      attestation,
      signature,
      canonicalHash,
      action,
      verifierWallet: deps.executor.verifierWallet || cohort.verifier,
      recordedAt: nowDate,
    });
  } catch {
    return {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "Could not persist attestation decision.",
    };
  }

  if (reservation.kind === "REPLAYED") {
    if (reservation.record.txStatus === "FAILED") {
      return {
        ok: false,
        status: 409,
        code: "ATTESTATION_EXECUTION_FAILED",
        message:
          "Decision ID previously failed on-chain execution. Query the status endpoint for failure details.",
      };
    }
    return {
      ok: true,
      status: 200,
      body: buildReplayResponse(
        reservation.record as B2bStoredAttestationRecord & { txStatus: "PENDING" | "CONFIRMED" },
      ),
    };
  }
  if (reservation.kind === "ATTESTATION_CONFLICT") {
    return {
      ok: false,
      status: 409,
      code: "ATTESTATION_CONFLICT",
      message: "Decision ID was already recorded with a different attestation payload.",
    };
  }
  if (reservation.kind === "COMMITMENT_ALREADY_DECIDED") {
    return {
      ok: false,
      status: 409,
      code: "COMMITMENT_ALREADY_DECIDED",
      message: "Commitment already has an active or confirmed verifier decision.",
    };
  }

  try {
    const execution = await deps.executor.executeDecision({
      attestation,
      action,
      reviewDecisionId: reservation.reviewDecisionId,
      evaluatedAtSec,
    });
    await deps.store.confirmDecision({
      reviewDecisionId: reservation.reviewDecisionId,
      commitmentAddress: attestation.commitmentAddress,
      action,
      txStatus: execution.txStatus,
      txSignature: execution.txSignature,
    });
    return {
      ok: true,
      status: 201,
      body: {
        status: "ACCEPTED",
        replayed: false,
        decisionId: attestation.decisionId,
        reviewDecisionId: reservation.reviewDecisionId,
        issuerId: attestation.issuerId,
        commitmentAddress: attestation.commitmentAddress,
        outcome: attestation.outcome,
        action,
        txStatus: execution.txStatus,
        txSignature: execution.txSignature,
        canonicalHash,
        recordedAt: reservation.recordedAt,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await deps.store.releaseFailedReservation({
      issuerId: attestation.issuerId,
      decisionId: attestation.decisionId,
      reviewDecisionId: reservation.reviewDecisionId,
      commitmentAddress: attestation.commitmentAddress,
      action,
      errorMessage: message,
    });
    return {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "Verifier pipeline failed to record decision on chain. Retry with the same decisionId.",
    };
  }
}

export type InternalKeyCheckResult =
  | { ok: true }
  | {
      ok: false;
      status: 401 | 503;
      code: "UNAUTHENTICATED" | "TEMPORARILY_UNAVAILABLE";
      message: string;
    };

export function verifyInternalB2bApiKey(
  headers: Headers,
  expectedKey: string | undefined = process.env.LOCKIN_B2B_INTERNAL_API_KEY,
): InternalKeyCheckResult {
  const configured = (expectedKey ?? "").trim();
  if (configured.length === 0) {
    return {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "Internal B2B API is not configured in this environment.",
    };
  }

  const provided = headers.get("x-lockin-internal-key")?.trim() ?? "";
  if (provided.length === 0) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Valid internal B2B API key required.",
    };
  }

  const expectedDigest = createHash("sha256").update(configured, "utf8").digest();
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  if (!timingSafeEqual(expectedDigest, providedDigest)) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Valid internal B2B API key required.",
    };
  }

  return { ok: true };
}

export function verifyPerIssuerB2bApiKey(
  headers: Headers,
  issuer: B2bIssuerRecord | null,
): boolean {
  if (issuer?.status !== "ACTIVE") return false;
  const expectedHash = issuer.apiKeyHash?.trim().toLowerCase() ?? "";
  if (expectedHash.length !== 64) return false;
  const provided = headers.get("x-lockin-internal-key")?.trim() ?? "";
  if (provided.length === 0) return false;
  const providedHash = createHash("sha256").update(provided, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expectedHash, "utf8");
  const providedBuf = Buffer.from(providedHash, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

function extractBodyIssuerId(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const att = (body as { attestation?: unknown }).attestation;
  if (typeof att !== "object" || att === null) return null;
  const issuerId = (att as { issuerId?: unknown }).issuerId;
  return typeof issuerId === "string" && isValidB2bIssuerId(issuerId) ? issuerId : null;
}

function buildDefaultLiveIssuerRegistry(): B2bIssuerRegistry | null {
  const config = getServerConfig();
  if (!config.databaseUrl) return null;
  const pool = getDbPool();
  return new PostgresB2bIssuerRegistry(
    pool,
    parseB2bIssuerRegistryFromEnv(process.env.LOCKIN_B2B_ISSUER_REGISTRY_JSON),
  );
}

export function buildDefaultLiveB2bDeps(): B2bVerifierDeps | null {
  const config = getServerConfig();
  if (!config.databaseUrl) {
    return null;
  }
  const approvedMappings = buildApprovedCohortMappings(config);
  if (approvedMappings.length === 0) {
    return null;
  }
  const courseIdByCohort = new Map(
    approvedMappings.map((entry) => [entry.policyAddress, entry.courseId]),
  );
  const pool = getDbPool();
  const issuerRegistry = new PostgresB2bIssuerRegistry(
    pool, parseB2bIssuerRegistryFromEnv(process.env.LOCKIN_B2B_ISSUER_REGISTRY_JSON),
  );
  const chainClient = new SolanaChainClient(config.rpcUrl, config.programId);
  const store = new PostgresB2bAttestationStore(pool);

  return {
    cluster: config.cluster,
    issuerRegistry,
    chainClient,
    store,
    executor: {
      // Empty verifierWallet instructs verifyAndRecordB2bAttestation to use the
      // on-chain cohort policy's verifier pubkey without holding keys in web runtime.
      verifierWallet: "",
      async executeDecision() {
        return { txStatus: "PENDING", txSignature: null };
      },
    },
    resolveApprovedCourseIdForCohort(cohortAddress: string) {
      return courseIdByCohort.get(cohortAddress) ?? null;
    },
  };
}

export async function respondToB2bAttestation(
  request: NextRequest,
  injectedDeps?: B2bVerifierDeps,
  options?: { internalApiKey?: string },
): Promise<NextResponse> {
  const requiresAuth = !injectedDeps || options?.internalApiKey !== undefined;
  let internalAuthorized = !requiresAuth;
  let keyCheck: InternalKeyCheckResult | null = null;

  if (requiresAuth) {
    keyCheck = verifyInternalB2bApiKey(
      request.headers,
      options?.internalApiKey ?? process.env.LOCKIN_B2B_INTERNAL_API_KEY,
    );
    if (keyCheck.ok) {
      internalAuthorized = true;
    } else if ((request.headers.get("x-lockin-internal-key")?.trim() ?? "").length === 0) {
      return apiError(keyCheck.status, keyCheck.code, keyCheck.message);
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    if (!internalAuthorized) {
      return apiError(401, "UNAUTHENTICATED", "Valid internal B2B API key required.");
    }
    return apiError(400, "BAD_REQUEST", "Request body must be valid JSON.");
  }

  let deps: B2bVerifierDeps | null;
  try {
    deps = injectedDeps ?? buildDefaultLiveB2bDeps();
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "B2B verifier configuration is unavailable.",
    );
  }

  if (!deps) {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Internal B2B verifier is not configured in this environment.",
    );
  }

  if (!internalAuthorized) {
    const bodyIssuerId = extractBodyIssuerId(body);
    try {
      const issuer = bodyIssuerId ? await deps.issuerRegistry.getIssuer(bodyIssuerId) : null;
      if (!verifyPerIssuerB2bApiKey(request.headers, issuer)) {
        return apiError(401, "UNAUTHENTICATED", "Valid internal B2B API key required.");
      }
    } catch {
      return apiError(503, "TEMPORARILY_UNAVAILABLE", "The B2B verifier is temporarily unavailable.");
    }
  }

  try {
    const result = await verifyAndRecordB2bAttestation(body, deps);
    if (!result.ok) return apiError(result.status, result.code, result.message);
    return apiJson(result.body, result.status);
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "The B2B verifier is temporarily unavailable.");
  }
}

export async function respondToB2bAttestationStatus(
  request: NextRequest,
  params: { issuerId: string; decisionId: string },
  injectedStore?: B2bAttestationStore,
  options?: { internalApiKey?: string; issuerRegistry?: B2bIssuerRegistry },
): Promise<NextResponse> {
  if (!injectedStore || options?.internalApiKey !== undefined) {
    const keyCheck = verifyInternalB2bApiKey(
      request.headers,
      options?.internalApiKey ?? process.env.LOCKIN_B2B_INTERNAL_API_KEY,
    );
    if (!keyCheck.ok) {
      const provided = request.headers.get("x-lockin-internal-key")?.trim() ?? "";
      let issuerAuthorized = false;
      if (provided.length > 0 && isValidB2bIssuerId(params.issuerId)) {
        try {
          const registry = options?.issuerRegistry ?? buildDefaultLiveIssuerRegistry();
          if (registry) {
            const issuer = await registry.getIssuer(params.issuerId);
            issuerAuthorized = verifyPerIssuerB2bApiKey(request.headers, issuer);
          }
        } catch {
          return apiError(503, "TEMPORARILY_UNAVAILABLE", "The B2B verifier is temporarily unavailable.");
        }
      }
      if (!issuerAuthorized) {
        if (keyCheck.status === 503 && provided.length > 0) {
          return apiError(401, "UNAUTHENTICATED", "Valid internal B2B API key required.");
        }
        return apiError(keyCheck.status, keyCheck.code, keyCheck.message);
      }
    }
  }

  if (!isValidB2bIssuerId(params.issuerId)) {
    return apiError(400, "BAD_REQUEST", "issuerId path parameter is invalid.");
  }
  if (!isValidB2bUuid(params.decisionId)) {
    return apiError(400, "BAD_REQUEST", "decisionId path parameter must be a valid UUID.");
  }

  let store: B2bAttestationStore;
  try {
    if (injectedStore) {
      store = injectedStore;
    } else {
      const config = getServerConfig();
      if (!config.databaseUrl) {
        return apiError(
          503,
          "TEMPORARILY_UNAVAILABLE",
          "Internal B2B status store is not configured in this environment.",
        );
      }
      store = new PostgresB2bAttestationStore(getDbPool());
    }
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Internal B2B status store is temporarily unavailable.",
    );
  }

  try {
    const status = await store.getAttestationStatus(params.issuerId, params.decisionId);
    if (!status) {
      return apiError(
        404,
        "ATTESTATION_NOT_FOUND",
        "Attestation not found for this issuer and decision ID.",
      );
    }
    return apiJson(status, 200);
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Could not load attestation execution status.",
    );
  }
}
