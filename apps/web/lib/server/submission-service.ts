import { randomUUID } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import type { Pool } from "pg";
import type { components } from "../generated/phase-a";
import type { ServiceResult } from "./auth";
import type { ServerConfig } from "./config";
import {
  canonicalizeSubmissionPayload,
  isValidUuid,
  toRfc3339Seconds,
} from "./crypto";
import { type Queryable, acquireCommitmentLock, withTransaction } from "./db";
import {
  type CourseGradingConfig,
  type MilestoneKind,
  type MilestoneStatus,
  evaluateSubmissionMilestones,
  getCourseGradingConfig,
  getValidOptionsForCourse,
} from "./course-grading";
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
  quizScore: number | null;
  quizTotal: number | null;
  quizPassingScore: number | null;
  quizPassed: boolean | null;
  quizGradedAt: Date | null;
}

export interface StoredMilestoneProgress {
  id: string;
  commitmentAddress: string;
  cohortId: string;
  wallet: string;
  courseId: string;
  milestoneKey: string;
  milestoneKind: MilestoneKind;
  status: MilestoneStatus;
  score: number | null;
  maxScore: number | null;
  passingScore: number | null;
  latestSubmissionId: string;
  evaluatedAt: Date;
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
  upsertMilestones(records: readonly StoredMilestoneProgress[]): Promise<void>;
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
  quiz_score: number | null;
  quiz_total: number | null;
  quiz_passing_score: number | null;
  quiz_passed: boolean | null;
  quiz_graded_at: Date | string | null;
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
    quizScore: row.quiz_score !== null ? Number(row.quiz_score) : null,
    quizTotal: row.quiz_total !== null ? Number(row.quiz_total) : null,
    quizPassingScore: row.quiz_passing_score !== null ? Number(row.quiz_passing_score) : null,
    quizPassed: row.quiz_passed,
    quizGradedAt: row.quiz_graded_at ? new Date(row.quiz_graded_at) : null,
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
             retake_unlocked_at, quiz_score, quiz_total, quiz_passing_score,
             quiz_passed, quiz_graded_at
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
             retake_unlocked_at, quiz_score, quiz_total, quiz_passing_score,
             quiz_passed, quiz_graded_at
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
        request_hash, answers_json, artifact_url, rubric_version, received_at,
        quiz_score, quiz_total, quiz_passing_score, quiz_passed, quiz_graded_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8::jsonb, $9, $10, $11,
        $12, $13, $14, $15, $16
      )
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
        submission.quizScore,
        submission.quizTotal,
        submission.quizPassingScore,
        submission.quizPassed,
        submission.quizGradedAt ? submission.quizGradedAt.toISOString() : null,
      ],
    );
  }

  async upsertMilestones(records: readonly StoredMilestoneProgress[]): Promise<void> {
    for (const record of records) {
      await this.db.query(
        `
        INSERT INTO milestone_progress (
          id, commitment_address, cohort_id, wallet, course_id,
          milestone_key, milestone_kind, status, score, max_score,
          passing_score, latest_submission_id, evaluated_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10,
          $11, $12, $13, $13
        )
        ON CONFLICT (commitment_address, milestone_key) DO UPDATE SET
          milestone_kind = EXCLUDED.milestone_kind,
          status = EXCLUDED.status,
          score = EXCLUDED.score,
          max_score = EXCLUDED.max_score,
          passing_score = EXCLUDED.passing_score,
          latest_submission_id = EXCLUDED.latest_submission_id,
          evaluated_at = EXCLUDED.evaluated_at,
          updated_at = EXCLUDED.updated_at
        `,
        [
          record.id,
          record.commitmentAddress,
          record.cohortId,
          record.wallet,
          record.courseId,
          record.milestoneKey,
          record.milestoneKind,
          record.status,
          record.score,
          record.maxScore,
          record.passingScore,
          record.latestSubmissionId,
          record.evaluatedAt.toISOString(),
        ],
      );
    }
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
  readonly milestones: StoredMilestoneProgress[] = [];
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
        upsertMilestones: async (records) => {
          for (const record of records) {
            const idx = this.milestones.findIndex(
              (item) =>
                item.commitmentAddress === record.commitmentAddress &&
                item.milestoneKey === record.milestoneKey,
            );
            if (idx >= 0) {
              this.milestones[idx] = { ...record };
            } else {
              this.milestones.push({ ...record });
            }
          }
        },
      };
      return await fn(tx);
    } finally {
      release();
    }
  }

  listMilestonesByCommitment(commitmentAddress: string): StoredMilestoneProgress[] {
    return this.milestones.filter((item) => item.commitmentAddress === commitmentAddress);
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
    gradingConfig?: CourseGradingConfig;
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

      const courseId = params.config.course.courseId;
      const gradingConfig =
        params.gradingConfig ??
        getCourseGradingConfig(courseId, cohort.rubricVersion, cohort.cohortAddress);
      if (
        !gradingConfig ||
        gradingConfig.courseId !== courseId ||
        gradingConfig.rubricVersion !== cohort.rubricVersion
      ) {
        return {
          ok: false,
          status: 503,
          code: "TEMPORARILY_UNAVAILABLE",
          message: "The published course rubric is temporarily unavailable.",
        };
      }

      const validOptions = getValidOptionsForCourse(gradingConfig);
      const invalidAnswer = parsed.data.answers.find(
        (answer) => !validOptions.get(answer.questionId)?.has(answer.optionId),
      );
      if (invalidAnswer) {
        return {
          ok: false,
          status: 400,
          code: "BAD_REQUEST",
          message: `Answer for "${invalidAnswer.questionId}" does not match the published rubric.`,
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

      const evaluation = evaluateSubmissionMilestones(
        parsed.data.answers,
        parsed.data.artifactUrl ?? null,
        gradingConfig,
        receivedAt,
      );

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
        rubricVersion: gradingConfig.rubricVersion,
        receivedAt,
        quizScore: evaluation.quiz.score,
        quizTotal: evaluation.quiz.total,
        quizPassingScore: evaluation.quiz.passingScore,
        quizPassed: evaluation.quiz.passed,
        quizGradedAt: evaluation.quiz.gradedAt,
      };
      await tx.insert(created);

      const milestoneRecords: StoredMilestoneProgress[] = evaluation.milestones.map((m) => ({
        id: randomUUID(),
        commitmentAddress: commitment.address,
        cohortId: cohort.cohortId,
        wallet: params.wallet,
        courseId: gradingConfig.courseId,
        milestoneKey: m.milestoneKey,
        milestoneKind: m.milestoneKind,
        status: m.status,
        score: m.score,
        maxScore: m.maxScore,
        passingScore: m.passingScore,
        latestSubmissionId: created.id,
        evaluatedAt: m.evaluatedAt,
      }));
      await tx.upsertMilestones(milestoneRecords);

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
