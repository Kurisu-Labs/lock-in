import { randomUUID } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import type { Pool } from "pg";
import { GRADED_QUESTIONS } from "../course-content";
import type { components } from "../generated/phase-a";
import type { ServiceResult } from "./auth";
import type { ServerConfig } from "./config";
import {
  canonicalizeSubmissionPayload,
  isValidUuid,
  toRfc3339Seconds,
} from "./crypto";
import { type Queryable, acquireCommitmentLock, withTransaction } from "./db";
import { type ChainClient, ChainUnavailableError, deriveCommitmentPda } from "./solana";

export interface StoredSubmission {
  id: string;
  commitmentAddress: string;
  cohortId: string;
  wallet: string;
  attempt: number;
  idempotencyKey: string;
  requestHash: string;
  answers: readonly { questionId: string; optionId: string }[];
  artifactUrl: string | null;
  rubricVersion: string;
  receivedAt: Date;
  retakeUnlockedAt: Date | null;
}

export interface SubmissionStore {
  findByIdempotencyKey(
    commitmentAddress: string,
    idempotencyKey: string,
  ): Promise<StoredSubmission | null>;
  withCommitmentLock<T>(
    commitmentAddress: string,
    fn: (tx: LockedSubmissionStore) => Promise<T>,
  ): Promise<T>;
}

export interface LockedSubmissionStore {
  findByIdempotencyKey(
    commitmentAddress: string,
    idempotencyKey: string,
  ): Promise<StoredSubmission | null>;
  listByCommitment(commitmentAddress: string): Promise<StoredSubmission[]>;
  insert(submission: Omit<StoredSubmission, "retakeUnlockedAt">): Promise<void>;
}

function mapSubmissionRow(row: {
  id: string;
  commitment_address: string;
  cohort_id: string;
  wallet: string;
  attempt: number;
  idempotency_key: string;
  request_hash: string;
  answers_json: { questionId: string; optionId: string }[];
  artifact_url: string | null;
  rubric_version: string;
  received_at: Date | string;
  retake_unlocked_at: Date | string | null;
}): StoredSubmission {
  return {
    id: row.id,
    commitmentAddress: row.commitment_address,
    cohortId: row.cohort_id,
    wallet: row.wallet,
    attempt: Number(row.attempt),
    idempotencyKey: row.idempotency_key,
    requestHash: row.request_hash,
    answers: row.answers_json,
    artifactUrl: row.artifact_url,
    rubricVersion: row.rubric_version,
    receivedAt: new Date(row.received_at),
    retakeUnlockedAt: row.retake_unlocked_at ? new Date(row.retake_unlocked_at) : null,
  };
}

class PostgresLockedSubmissionStore implements LockedSubmissionStore {
  constructor(private readonly db: Queryable) {}

  async findByIdempotencyKey(
    commitmentAddress: string,
    idempotencyKey: string,
  ): Promise<StoredSubmission | null> {
    const result = await this.db.query<Parameters<typeof mapSubmissionRow>[0]>(
      `
      SELECT id, commitment_address, cohort_id, wallet, attempt, idempotency_key,
             request_hash, answers_json, artifact_url, rubric_version, received_at,
             retake_unlocked_at
      FROM submissions
      WHERE commitment_address = $1 AND idempotency_key = $2
      LIMIT 1
      `,
      [commitmentAddress, idempotencyKey],
    );
    return result.rows[0] ? mapSubmissionRow(result.rows[0]) : null;
  }

  async listByCommitment(commitmentAddress: string): Promise<StoredSubmission[]> {
    const result = await this.db.query<Parameters<typeof mapSubmissionRow>[0]>(
      `
      SELECT id, commitment_address, cohort_id, wallet, attempt, idempotency_key,
             request_hash, answers_json, artifact_url, rubric_version, received_at,
             retake_unlocked_at
      FROM submissions
      WHERE commitment_address = $1
      ORDER BY attempt ASC
      `,
      [commitmentAddress],
    );
    return result.rows.map(mapSubmissionRow);
  }

  async insert(submission: Omit<StoredSubmission, "retakeUnlockedAt">): Promise<void> {
    await this.db.query(
      `
      INSERT INTO submissions (
        id, commitment_address, cohort_id, wallet, attempt, idempotency_key,
        request_hash, answers_json, artifact_url, rubric_version, received_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
      `,
      [
        submission.id,
        submission.commitmentAddress,
        submission.cohortId,
        submission.wallet,
        submission.attempt,
        submission.idempotencyKey,
        submission.requestHash,
        JSON.stringify(submission.answers),
        submission.artifactUrl,
        submission.rubricVersion,
        submission.receivedAt.toISOString(),
      ],
    );
  }
}

export class PostgresSubmissionStore implements SubmissionStore {
  constructor(private readonly pool: Pool) {}

  findByIdempotencyKey(
    commitmentAddress: string,
    idempotencyKey: string,
  ): Promise<StoredSubmission | null> {
    return new PostgresLockedSubmissionStore(this.pool).findByIdempotencyKey(
      commitmentAddress,
      idempotencyKey,
    );
  }

  withCommitmentLock<T>(
    commitmentAddress: string,
    fn: (tx: LockedSubmissionStore) => Promise<T>,
  ): Promise<T> {
    return withTransaction(this.pool, async (client) => {
      await acquireCommitmentLock(client, commitmentAddress);
      return fn(new PostgresLockedSubmissionStore(client));
    });
  }
}

export class MemorySubmissionStore implements SubmissionStore {
  readonly rows: StoredSubmission[] = [];
  private readonly locks = new Map<string, Promise<void>>();

  async findByIdempotencyKey(
    commitmentAddress: string,
    idempotencyKey: string,
  ): Promise<StoredSubmission | null> {
    return (
      this.rows.find(
        (row) =>
          row.commitmentAddress === commitmentAddress && row.idempotencyKey === idempotencyKey,
      ) ?? null
    );
  }

  async withCommitmentLock<T>(
    commitmentAddress: string,
    fn: (tx: LockedSubmissionStore) => Promise<T>,
  ): Promise<T> {
    const previous = this.locks.get(commitmentAddress) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.locks.set(commitmentAddress, previous.then(() => next));
    await previous;

    try {
      const tx: LockedSubmissionStore = {
        findByIdempotencyKey: (addr, key) => this.findByIdempotencyKey(addr, key),
        listByCommitment: async (addr) =>
          this.rows
            .filter((row) => row.commitmentAddress === addr)
            .sort((a, b) => a.attempt - b.attempt),
        insert: async (submission) => {
          const duplicateAttempt = this.rows.some(
            (row) =>
              row.commitmentAddress === submission.commitmentAddress &&
              row.attempt === submission.attempt,
          );
          if (duplicateAttempt) {
            throw new Error("Duplicate attempt constraint violation.");
          }
          this.rows.push({ ...submission, retakeUnlockedAt: null });
        },
      };
      return await fn(tx);
    } finally {
      release();
    }
  }

  unlockRetake(commitmentAddress: string, at: Date = new Date()): void {
    const attempt1 = this.rows.find(
      (row) => row.commitmentAddress === commitmentAddress && row.attempt === 1,
    );
    if (attempt1) {
      attempt1.retakeUnlockedAt = at;
    }
  }
}

const RUBRIC_OPTIONS = new Map<string, Set<string>>(
  GRADED_QUESTIONS.map((q) => [q.questionId, new Set(q.options.map((o) => o.optionId))]),
);

function parseSubmissionBody(
  input: unknown,
):
  | { ok: true; data: components["schemas"]["SubmissionRequest"] }
  | { ok: false; message: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }

  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "answers" && key !== "artifactUrl") {
      return { ok: false, message: `Unknown field "${key}" in submission body.` };
    }
  }

  if (!Array.isArray(record.answers) || record.answers.length < 1 || record.answers.length > 50) {
    return { ok: false, message: "Provide between 1 and 50 quiz answers." };
  }

  const seenQuestions = new Set<string>();
  const answers: { questionId: string; optionId: string }[] = [];

  for (const entry of record.answers) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, message: "Each answer must be an object with questionId and optionId." };
    }
    const item = entry as Record<string, unknown>;
    const itemKeys = Object.keys(item);
    if (
      itemKeys.length !== 2 ||
      typeof item.questionId !== "string" ||
      typeof item.optionId !== "string"
    ) {
      return { ok: false, message: "Each answer must contain only questionId and optionId." };
    }
    if (
      item.questionId.length < 1 ||
      item.questionId.length > 64 ||
      item.optionId.length < 1 ||
      item.optionId.length > 64
    ) {
      return { ok: false, message: "Answer identifiers must be between 1 and 64 characters." };
    }
    if (seenQuestions.has(item.questionId)) {
      return { ok: false, message: `Duplicate answer for question "${item.questionId}".` };
    }
    const validOptions = RUBRIC_OPTIONS.get(item.questionId);
    if (!validOptions?.has(item.optionId)) {
      return {
        ok: false,
        message: `Answer for "${item.questionId}" does not match the published rubric.`,
      };
    }
    seenQuestions.add(item.questionId);
    answers.push({ questionId: item.questionId, optionId: item.optionId });
  }

  let artifactUrl: string | undefined;
  if (record.artifactUrl !== undefined) {
    if (
      typeof record.artifactUrl !== "string" ||
      record.artifactUrl.length > 2048 ||
      !record.artifactUrl.startsWith("https://")
    ) {
      return { ok: false, message: "artifactUrl must be a valid https:// URL up to 2048 chars." };
    }
    try {
      const parsed = new URL(record.artifactUrl);
      if (parsed.protocol !== "https:") {
        return { ok: false, message: "artifactUrl must use https://." };
      }
    } catch {
      return { ok: false, message: "artifactUrl must be a valid URL." };
    }
    artifactUrl = record.artifactUrl;
  }

  return {
    ok: true,
    data: artifactUrl !== undefined ? { answers, artifactUrl } : { answers },
  };
}

function toReceipt(row: StoredSubmission): components["schemas"]["SubmissionReceipt"] {
  return {
    submissionId: row.id,
    attempt: row.attempt,
    receivedAt: toRfc3339Seconds(row.receivedAt),
  };
}

export async function recordLearnerSubmission(
  chain: ChainClient,
  store: SubmissionStore,
  params: {
    wallet: string;
    idempotencyKey: string | null;
    body: unknown;
    config: ServerConfig;
    now?: Date;
  },
): Promise<ServiceResult<components["schemas"]["SubmissionReceipt"]>> {
  if (!isValidUuid(params.idempotencyKey)) {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: "Provide a valid UUID Idempotency-Key header.",
    };
  }

  const parsed = parseSubmissionBody(params.body);
  if (!parsed.ok) {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: parsed.message,
    };
  }

  if (!params.config.cohortAddress) {
    return {
      ok: false,
      status: 404,
      code: "COHORT_NOT_FOUND",
      message: "No published cohort is configured.",
    };
  }

  let commitmentAddress: string;
  try {
    commitmentAddress = deriveCommitmentPda(
      new PublicKey(params.config.programId),
      new PublicKey(params.config.cohortAddress),
      new PublicKey(params.wallet),
    ).toBase58();
  } catch {
    return {
      ok: false,
      status: 404,
      code: "COHORT_NOT_FOUND",
      message: "Invalid cohort configuration.",
    };
  }

  const requestHash = canonicalizeSubmissionPayload(parsed.data);

  // Per OpenAPI contract, replay with matching key + body returns 200 even after cutoff closes.
  const preExisting = await store.findByIdempotencyKey(commitmentAddress, params.idempotencyKey);
  if (preExisting) {
    if (preExisting.requestHash === requestHash) {
      return { ok: true, status: 200, data: toReceipt(preExisting) };
    }
    return {
      ok: false,
      status: 409,
      code: "IDEMPOTENCY_CONFLICT",
      message: "The key was already used for different content.",
    };
  }

  try {
    const cohort = await chain.getCohort(params.config.cohortAddress);
    if (!cohort) {
      return {
        ok: false,
        status: 404,
        code: "COHORT_NOT_FOUND",
        message: "The configured cohort was not found on Solana Devnet.",
      };
    }

    const { commitment } = await chain.getPermitAndCommitment(
      params.config.cohortAddress,
      params.wallet,
    );
    if (!commitment) {
      return {
        ok: false,
        status: 404,
        code: "COMMITMENT_NOT_FOUND",
        message: "Lock your deposit before submitting work.",
      };
    }

    const receivedAt = params.now ?? new Date();
    const receivedAtSec = Math.floor(receivedAt.getTime() / 1000);
    if (
      commitment.state !== "ACTIVE" ||
      commitment.withdrawnAt !== null ||
      receivedAtSec >= commitment.cutoffAt
    ) {
      return {
        ok: false,
        status: 409,
        code: "SUBMISSION_CLOSED",
        message: "The submission window has closed.",
      };
    }

    return await store.withCommitmentLock(commitment.address, async (tx) => {
      const existing = await tx.findByIdempotencyKey(
        commitment.address,
        params.idempotencyKey as string,
      );
      if (existing) {
        if (existing.requestHash === requestHash) {
          return { ok: true, status: 200, data: toReceipt(existing) };
        }
        return {
          ok: false,
          status: 409,
          code: "IDEMPOTENCY_CONFLICT",
          message: "The key was already used for different content.",
        };
      }

      const attempts = await tx.listByCommitment(commitment.address);
      if (attempts.length >= 2) {
        return {
          ok: false,
          status: 409,
          code: "ATTEMPT_LIMIT_REACHED",
          message: "You have already used both allowed attempts.",
        };
      }

      let nextAttempt: number;
      if (attempts.length === 0) {
        nextAttempt = 1;
      } else {
        const attempt1 = attempts[0];
        if (!attempt1 || attempt1.retakeUnlockedAt === null) {
          return {
            ok: false,
            status: 409,
            code: "RETAKE_NOT_AVAILABLE",
            message: "A retake opens only after your first attempt is reviewed and misses the guide.",
          };
        }
        nextAttempt = 2;
      }

      const created: Omit<StoredSubmission, "retakeUnlockedAt"> = {
        id: randomUUID(),
        commitmentAddress: commitment.address,
        cohortId: cohort.cohortId,
        wallet: params.wallet,
        attempt: nextAttempt,
        idempotencyKey: params.idempotencyKey as string,
        requestHash,
        answers: parsed.data.answers,
        artifactUrl: parsed.data.artifactUrl ?? null,
        rubricVersion: cohort.rubricVersion,
        receivedAt,
      };
      await tx.insert(created);

      return {
        ok: true,
        status: 201,
        data: {
          submissionId: created.id,
          attempt: created.attempt,
          receivedAt: toRfc3339Seconds(created.receivedAt),
        },
      };
    });
  } catch (error) {
    if (error instanceof ChainUnavailableError) {
      return {
        ok: false,
        status: 503,
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Devnet state is temporarily unavailable.",
      };
    }
    return {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "Could not record your submission right now.",
    };
  }
}
