import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import {
  type CourseGradingConfig,
  type MilestoneKind,
  type MilestoneStatus,
  getCourseGradingConfig,
} from "./course-grading";
import { toRfc3339Seconds } from "./crypto";
import type { Queryable } from "./db";
import {
  type ExistingSettlementJob,
  RetryExhaustedError,
  executeWithRetry,
  shouldAttemptJobNow,
} from "./ops-core";
import type { OnChainCohortState, OnChainCommitment } from "./solana";

if (typeof window !== "undefined") {
  throw new Error(
    "apps/web/lib/server/review-routing.ts is server-only and must never be imported in browser code.",
  );
}

export type WorkerJobType =
  | "RECORD_PASS"
  | "FINALIZE_UNAPPEALED"
  | "CANCEL_TIMED_OUT"
  | "SETTLE"
  | "B2B_DECISION";

export interface ReviewSubmissionRecord {
  id: string;
  commitmentAddress: string;
  attempt: number;
  receivedAt: Date;
  rubricVersion: string;
  quizScore: number | null;
  quizTotal: number | null;
  quizPassingScore: number | null;
  quizPassed: boolean | null;
  artifactUrl: string | null;
  retakeUnlockedAt: Date | null;
}

export interface ReviewMilestoneRecord {
  milestoneKey: string;
  milestoneKind: MilestoneKind;
  status: MilestoneStatus;
  score: number | null;
  maxScore: number | null;
  passingScore: number | null;
  latestSubmissionId: string | null;
  courseId: string;
}

export interface ReviewDecisionRecord {
  id: string;
  commitmentAddress: string;
  submissionId: string | null;
  action:
    | "MARK_RETAKE"
    | "RECORD_PASS"
    | "RECORD_PROVISIONAL_FAIL"
    | "RESOLVE_APPEAL"
    | "CANCEL_INCIDENT";
  outcome: "PASS" | "FAIL" | "CANCELLED" | null;
  txStatus: "PENDING" | "CONFIRMED" | "FAILED";
  txSignature: string | null;
  reason: string;
  updatedAt: Date;
  isB2b?: boolean;
}

export type MentorQueueReason =
  | "ARTIFACT_REVIEW_REQUIRED"
  | "QUIZ_BELOW_THRESHOLD"
  | "NO_SUBMISSION_PAST_CUTOFF"
  | "APPEAL_REVIEW_REQUIRED";

export type MentorSuggestedAction =
  | "pass_or_fail"
  | "unlock_retake_or_fail"
  | "provisional_fail"
  | "resolve_appeal";

export interface MentorQueueItem {
  commitmentAddress: string;
  wallet: string;
  state: OnChainCommitment["state"];
  queueReason: MentorQueueReason;
  suggestedAction: MentorSuggestedAction;
  cutoffAt: string;
  reviewDueAt: string;
  appealReviewDueAt: string | null;
  latestSubmission: {
    id: string;
    attempt: number;
    receivedAt: string;
    quizScore: number | null;
    quizTotal: number | null;
    quizPassingScore: number | null;
    quizPassed: boolean | null;
    artifactUrl: string | null;
    retakeUnlocked: boolean;
  } | null;
  milestones: readonly ReviewMilestoneRecord[];
}

export type CommitmentReviewRoute =
  | {
      route: "AUTO_PASS";
      submissionId: string;
      receivedAtSec: number;
      reason: string;
      gradingConfig: CourseGradingConfig;
    }
  | {
      route: "MENTOR_QUEUE";
      item: MentorQueueItem;
    }
  | {
      route: "NO_ACTION";
      reason: string;
    };

export interface ClassifyReviewRouteInput {
  courseId: string;
  cohort: OnChainCohortState;
  commitment: OnChainCommitment;
  chainNow: number;
  now?: Date;
  pendingStaleSeconds?: number;
  submissions: readonly ReviewSubmissionRecord[];
  milestones: readonly ReviewMilestoneRecord[];
  decisions: readonly ReviewDecisionRecord[];
  gradingConfig?: CourseGradingConfig;
}

const MAX_SUBMISSION_ATTEMPTS = 2;
export const DEFAULT_PENDING_DECISION_STALE_SECONDS = 60;

export function isFreshPendingDecision(
  decision: ReviewDecisionRecord,
  nowMs: number,
  pendingStaleSeconds: number = DEFAULT_PENDING_DECISION_STALE_SECONDS,
): boolean {
  if (decision.txStatus !== "PENDING") return false;
  return nowMs - decision.updatedAt.getTime() < pendingStaleSeconds * 1000;
}

function isBlockingDecision(
  decision: ReviewDecisionRecord,
  nowMs: number,
  pendingStaleSeconds: number,
): boolean {
  if (decision.action === "MARK_RETAKE") return false;
  if (decision.isB2b) {
    return decision.txStatus === "CONFIRMED" || decision.txStatus === "PENDING";
  }
  if (decision.action === "RECORD_PASS") {
    if (decision.txStatus === "CONFIRMED") return true;
    // Only treat a recently-updated PENDING RECORD_PASS as in-flight.
    // If a worker crashed before sending the tx and the commitment is still ACTIVE
    // on-chain past the stale window, recovery can safely reuse and retry this row.
    if (decision.txStatus === "PENDING") {
      return isFreshPendingDecision(decision, nowMs, pendingStaleSeconds);
    }
    return false;
  }
  return decision.txStatus === "CONFIRMED" || decision.txStatus === "PENDING";
}

function isEligibleSubmissionTime(
  submission: ReviewSubmissionRecord,
  commitment: OnChainCommitment,
  chainNow: number,
): boolean {
  const receivedAtSec = Math.floor(submission.receivedAt.getTime() / 1000);
  return (
    receivedAtSec >= commitment.lockedAt &&
    receivedAtSec < commitment.cutoffAt &&
    receivedAtSec <= chainNow
  );
}

function buildMentorQueueItem(
  commitment: OnChainCommitment,
  queueReason: MentorQueueReason,
  suggestedAction: MentorSuggestedAction,
  latestSubmission: ReviewSubmissionRecord | null,
  milestones: readonly ReviewMilestoneRecord[],
): MentorQueueItem {
  return {
    commitmentAddress: commitment.address,
    wallet: commitment.learner,
    state: commitment.state,
    queueReason,
    suggestedAction,
    cutoffAt: toRfc3339Seconds(commitment.cutoffAt),
    reviewDueAt: toRfc3339Seconds(commitment.reviewDueAt),
    appealReviewDueAt:
      commitment.appealReviewDueAt !== null
        ? toRfc3339Seconds(commitment.appealReviewDueAt)
        : null,
    latestSubmission: latestSubmission
      ? {
          id: latestSubmission.id,
          attempt: latestSubmission.attempt,
          receivedAt: toRfc3339Seconds(latestSubmission.receivedAt),
          quizScore: latestSubmission.quizScore,
          quizTotal: latestSubmission.quizTotal,
          quizPassingScore: latestSubmission.quizPassingScore,
          quizPassed: latestSubmission.quizPassed,
          artifactUrl: latestSubmission.artifactUrl,
          retakeUnlocked: latestSubmission.retakeUnlockedAt !== null,
        }
      : null,
    milestones,
  };
}

/**
 * Determines whether a commitment is eligible for verifier auto-pass (quiz-only
 * courses whose required quiz milestones passed before cutoff), needs human
 * mentor review via CLI, or requires no review action.
 */
export function classifyCommitmentReviewRoute(
  input: ClassifyReviewRouteInput,
): CommitmentReviewRoute {
  const { cohort, commitment, chainNow, submissions, milestones, decisions } = input;
  const sortedSubmissions = [...submissions].sort((a, b) => b.attempt - a.attempt);
  const latestSubmission = sortedSubmissions[0] ?? null;

  if (commitment.state === "APPEALED") {
    if (
      commitment.appealReviewDueAt !== null &&
      chainNow >= commitment.appealReviewDueAt
    ) {
      return { route: "NO_ACTION", reason: "Appeal review window timed out." };
    }
    const appealResolved = decisions.some(
      (d) =>
        d.action === "RESOLVE_APPEAL" &&
        (d.txStatus === "CONFIRMED" || d.txStatus === "PENDING"),
    );
    if (appealResolved) {
      return { route: "NO_ACTION", reason: "Appeal resolution already recorded." };
    }
    return {
      route: "MENTOR_QUEUE",
      item: buildMentorQueueItem(
        commitment,
        "APPEAL_REVIEW_REQUIRED",
        "resolve_appeal",
        latestSubmission,
        milestones,
      ),
    };
  }

  if (commitment.state !== "ACTIVE") {
    return { route: "NO_ACTION", reason: `Commitment is in state ${commitment.state}.` };
  }

  if (chainNow >= commitment.reviewDueAt) {
    return { route: "NO_ACTION", reason: "Initial review window timed out." };
  }

  const nowMs = (input.now ?? new Date(chainNow * 1000)).getTime();
  const pendingStaleSeconds =
    input.pendingStaleSeconds ?? DEFAULT_PENDING_DECISION_STALE_SECONDS;
  if (decisions.some((d) => d.isB2b && d.txStatus === "PENDING")) {
    return { route: "NO_ACTION", reason: "Waiting for B2B decision execution." };
  }
  if (decisions.some((d) => d.isB2b && d.txStatus === "CONFIRMED")) {
    return { route: "NO_ACTION", reason: "A B2B review decision is already confirmed." };
  }
  if (decisions.some((d) => isBlockingDecision(d, nowMs, pendingStaleSeconds))) {
    return { route: "NO_ACTION", reason: "A review decision is already pending or confirmed." };
  }

  const gradingConfig =
    input.gradingConfig ??
    getCourseGradingConfig(input.courseId, cohort.rubricVersion, cohort.cohortAddress);
  if (
    !gradingConfig ||
    gradingConfig.courseId !== input.courseId ||
    gradingConfig.rubricVersion !== cohort.rubricVersion
  ) {
    return {
      route: "NO_ACTION",
      reason: "No registered grading config matches the cohort course and rubric version.",
    };
  }

  const eligibleSubmissions = sortedSubmissions.filter(
    (s) =>
      s.rubricVersion === gradingConfig.rubricVersion &&
      isEligibleSubmissionTime(s, commitment, chainNow),
  );

  if (eligibleSubmissions.length === 0) {
    if (chainNow >= commitment.cutoffAt) {
      return {
        route: "MENTOR_QUEUE",
        item: buildMentorQueueItem(
          commitment,
          "NO_SUBMISSION_PAST_CUTOFF",
          "provisional_fail",
          latestSubmission,
          milestones,
        ),
      };
    }
    return { route: "NO_ACTION", reason: "Waiting for learner submission before cutoff." };
  }

  const requiredMilestones = gradingConfig.milestones.filter((m) => m.required);
  const milestoneByKey = new Map(milestones.map((m) => [m.milestoneKey, m]));
  const isQuizOnlyCourse =
    !gradingConfig.requiresArtifact &&
    requiredMilestones.length > 0 &&
    requiredMilestones.every((m) => m.kind === "QUIZ");

  if (isQuizOnlyCourse) {
    const allQuizMilestonesPassed = requiredMilestones.every((required) => {
      const record = milestoneByKey.get(required.key);
      return (
        record !== undefined &&
        record.courseId === gradingConfig.courseId &&
        record.milestoneKind === "QUIZ" &&
        record.status === "PASSED"
      );
    });

    if (allQuizMilestonesPassed) {
      const milestoneSubmissionIds = new Set(
        requiredMilestones
          .map((required) => milestoneByKey.get(required.key)?.latestSubmissionId)
          .filter((id): id is string => Boolean(id)),
      );
      const passingSubmission = eligibleSubmissions.find(
        (sub) =>
          sub.quizPassed === true &&
          (milestoneSubmissionIds.size === 0 || milestoneSubmissionIds.has(sub.id)),
      );
      if (passingSubmission) {
        const receivedAtSec = Math.floor(passingSubmission.receivedAt.getTime() / 1000);
        return {
          route: "AUTO_PASS",
          submissionId: passingSubmission.id,
          receivedAtSec,
          reason: `Auto-passed quiz milestone (${passingSubmission.quizScore}/${passingSubmission.quizTotal}, threshold ${passingSubmission.quizPassingScore}).`,
          gradingConfig,
        };
      }
    }

    const latestEligible = eligibleSubmissions[0];
    const canOfferRetake =
      chainNow < commitment.cutoffAt &&
      commitment.withdrawnAt === null &&
      latestEligible.attempt < MAX_SUBMISSION_ATTEMPTS &&
      latestEligible.retakeUnlockedAt === null;

    return {
      route: "MENTOR_QUEUE",
      item: buildMentorQueueItem(
        commitment,
        "QUIZ_BELOW_THRESHOLD",
        canOfferRetake ? "unlock_retake_or_fail" : "provisional_fail",
        latestEligible,
        milestones,
      ),
    };
  }

  // Courses requiring an artifact/project (such as Solana Foundations) always route to mentor review.
  const latestEligible = eligibleSubmissions[0];
  const quizPassed = latestEligible.quizPassed === true;
  const hasArtifact = Boolean(latestEligible.artifactUrl);
  const canOfferRetake =
    chainNow < commitment.cutoffAt &&
    commitment.withdrawnAt === null &&
    latestEligible.attempt < MAX_SUBMISSION_ATTEMPTS &&
    latestEligible.retakeUnlockedAt === null;

  return {
    route: "MENTOR_QUEUE",
    item: buildMentorQueueItem(
      commitment,
      quizPassed && hasArtifact ? "ARTIFACT_REVIEW_REQUIRED" : "QUIZ_BELOW_THRESHOLD",
      quizPassed && hasArtifact
        ? "pass_or_fail"
        : canOfferRetake
          ? "unlock_retake_or_fail"
          : "pass_or_fail",
      latestEligible,
      milestones,
    ),
  };
}

export interface AutoPassStore {
  getReviewContext(
    commitmentAddress: string,
  ): Promise<{
    submissions: ReviewSubmissionRecord[];
    milestones: ReviewMilestoneRecord[];
    decisions: ReviewDecisionRecord[];
  }>;
  getJob(commitmentAddress: string, jobType: WorkerJobType): Promise<ExistingSettlementJob | null>;
  upsertAutoPassDecisionPending(params: {
    commitmentAddress: string;
    cohortId: string;
    wallet: string;
    submissionId: string;
    reason: string;
    verifierWallet: string;
    rubricVersion: string;
    pendingStaleSeconds?: number;
    now?: Date;
  }): Promise<{ decisionId: string; claimToken: string } | null>;
  markDecisionResult(
    decisionId: string,
    txStatus: "CONFIRMED" | "FAILED",
    txSignature: string | null,
    expectedClaimToken?: string,
  ): Promise<boolean>;
  recordJob(
    commitmentAddress: string,
    jobType: WorkerJobType,
    status: "CONFIRMED" | "FAILED",
    txSignature: string | null,
    lastError: string | null,
    attemptIncrement: number,
  ): Promise<void>;
}

export class PostgresAutoPassStore implements AutoPassStore {
  constructor(private readonly pool: Pool) {}

  getReviewContext(commitmentAddress: string) {
    return PostgresAutoPassStore.readReviewContext(this.pool, commitmentAddress);
  }

  static async readReviewContext(db: Queryable, commitmentAddress: string): Promise<{
    submissions: ReviewSubmissionRecord[];
    milestones: ReviewMilestoneRecord[];
    decisions: ReviewDecisionRecord[];
  }> {
    const [subRes, msRes, decRes] = await Promise.all([
      db.query<{
        id: string;
        commitment_address: string;
        attempt: number;
        received_at: Date | string;
        rubric_version: string;
        quiz_score: number | null;
        quiz_total: number | null;
        quiz_passing_score: number | null;
        quiz_passed: boolean | null;
        artifact_url: string | null;
        retake_unlocked_at: Date | string | null;
      }>(
        `
        SELECT id, commitment_address, attempt, received_at, rubric_version,
               quiz_score, quiz_total, quiz_passing_score, quiz_passed,
               artifact_url, retake_unlocked_at
        FROM submissions
        WHERE commitment_address = $1
        ORDER BY attempt ASC
        `,
        [commitmentAddress],
      ),
      db.query<{
        milestone_key: string;
        milestone_kind: MilestoneKind;
        status: MilestoneStatus;
        score: number | null;
        max_score: number | null;
        passing_score: number | null;
        latest_submission_id: string | null;
        course_id: string;
      }>(
        `
        SELECT milestone_key, milestone_kind, status, score, max_score,
               passing_score, latest_submission_id, course_id
        FROM milestone_progress
        WHERE commitment_address = $1
        ORDER BY milestone_key ASC
        `,
        [commitmentAddress],
      ),
      db.query<{
        id: string;
        commitment_address: string;
        submission_id: string | null;
        action: ReviewDecisionRecord["action"];
        outcome: ReviewDecisionRecord["outcome"];
        tx_status: ReviewDecisionRecord["txStatus"];
        tx_signature: string | null;
        reason: string;
        updated_at: Date | string;
        is_b2b: boolean;
      }>(
        `
        SELECT rd.id, rd.commitment_address, rd.submission_id, rd.action, rd.outcome,
               rd.tx_status, rd.tx_signature, rd.reason,
               COALESCE(rd.updated_at, rd.created_at) AS updated_at,
               EXISTS (
                 SELECT 1 FROM b2b_attestations AS ba
                 WHERE ba.review_decision_id = rd.id
               ) AS is_b2b
        FROM review_decisions AS rd
        WHERE rd.commitment_address = $1
        ORDER BY rd.created_at DESC
        `,
        [commitmentAddress],
      ),
    ]);

    return {
      submissions: subRes.rows.map((row) => ({
        id: row.id,
        commitmentAddress: row.commitment_address,
        attempt: Number(row.attempt),
        receivedAt: new Date(row.received_at),
        rubricVersion: row.rubric_version,
        quizScore: row.quiz_score !== null ? Number(row.quiz_score) : null,
        quizTotal: row.quiz_total !== null ? Number(row.quiz_total) : null,
        quizPassingScore: row.quiz_passing_score !== null ? Number(row.quiz_passing_score) : null,
        quizPassed: row.quiz_passed,
        artifactUrl: row.artifact_url,
        retakeUnlockedAt: row.retake_unlocked_at ? new Date(row.retake_unlocked_at) : null,
      })),
      milestones: msRes.rows.map((row) => ({
        milestoneKey: row.milestone_key,
        milestoneKind: row.milestone_kind,
        status: row.status,
        score: row.score !== null ? Number(row.score) : null,
        maxScore: row.max_score !== null ? Number(row.max_score) : null,
        passingScore: row.passing_score !== null ? Number(row.passing_score) : null,
        latestSubmissionId: row.latest_submission_id,
        courseId: row.course_id,
      })),
      decisions: decRes.rows.map((row) => ({
        id: row.id,
        commitmentAddress: row.commitment_address,
        submissionId: row.submission_id,
        action: row.action,
        outcome: row.outcome,
        txStatus: row.tx_status,
        txSignature: row.tx_signature,
        reason: row.reason,
        updatedAt: new Date(row.updated_at),
        isB2b: Boolean(row.is_b2b),
      })),
    };
  }

  async getJob(
    commitmentAddress: string,
    jobType: WorkerJobType,
  ): Promise<ExistingSettlementJob | null> {
    const result = await this.pool.query<{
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
      attempts: Number(row.attempts),
      updatedAt: new Date(row.updated_at),
    };
  }

  async upsertAutoPassDecisionPending(params: {
    commitmentAddress: string;
    cohortId: string;
    wallet: string;
    submissionId: string;
    reason: string;
    verifierWallet: string;
    rubricVersion: string;
    pendingStaleSeconds?: number;
    now?: Date;
  }): Promise<{ decisionId: string; claimToken: string } | null> {
    const staleSeconds = Math.max(
      1,
      Math.floor(params.pendingStaleSeconds ?? DEFAULT_PENDING_DECISION_STALE_SECONDS),
    );
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [
        `lockin:record_pass:${params.commitmentAddress}`,
      ]);

      // 0. Never create or overwrite an auto-pass row when any active B2B decision exists.
      const activeB2bRes = await client.query<{ id: string }>(
        `
        SELECT rd.id
        FROM review_decisions AS rd
        JOIN b2b_attestations AS ba ON ba.review_decision_id = rd.id
        WHERE rd.commitment_address = $1
          AND rd.tx_status IN ('PENDING', 'CONFIRMED')
        LIMIT 1
        FOR UPDATE
        `,
        [params.commitmentAddress],
      );
      if (activeB2bRes.rows[0]) {
        await client.query("COMMIT");
        return null;
      }

      // 1. Check any active (PENDING or CONFIRMED) RECORD_PASS row while locked.
      const activeRes = await client.query<{
        id: string;
        tx_status: ReviewDecisionRecord["txStatus"];
        is_b2b: boolean;
      }>(
        `
        SELECT rd.id, rd.tx_status,
               EXISTS (
                 SELECT 1 FROM b2b_attestations AS ba
                 WHERE ba.review_decision_id = rd.id
               ) AS is_b2b
        FROM review_decisions AS rd
        WHERE rd.commitment_address = $1
          AND rd.action = 'RECORD_PASS'
          AND rd.tx_status IN ('PENDING', 'CONFIRMED')
        FOR UPDATE
        `,
        [params.commitmentAddress],
      );
      const activeRow = activeRes.rows[0];
      if (activeRow) {
        if (activeRow.tx_status === "CONFIRMED" || activeRow.is_b2b) {
          await client.query("COMMIT");
          return null;
        }
        // Atomically take over only if the PENDING row is past the stale threshold and not B2B-owned.
        const takenOver = await client.query<{ id: string; claim_token: string }>(
          `
          UPDATE review_decisions
          SET submission_id = $2,
              reason = $3,
              reviewer_wallet = $4,
              rubric_version = $5,
              updated_at = clock_timestamp()
          WHERE id = $1
            AND action = 'RECORD_PASS'
            AND tx_status = 'PENDING'
            AND NOT EXISTS (
              SELECT 1 FROM b2b_attestations AS ba
              WHERE ba.review_decision_id = review_decisions.id
            )
            AND COALESCE(updated_at, created_at) <= clock_timestamp() - ($6::double precision * INTERVAL '1 second')
          RETURNING id, updated_at::text AS claim_token
          `,
          [
            activeRow.id,
            params.submissionId,
            params.reason,
            params.verifierWallet,
            params.rubricVersion,
            staleSeconds,
          ],
        );
        await client.query("COMMIT");
        if (!takenOver.rows[0]) {
          return null;
        }
        return {
          decisionId: takenOver.rows[0].id,
          claimToken: takenOver.rows[0].claim_token,
        };
      }

      // 2. Otherwise reuse the latest FAILED RECORD_PASS row so retries never duplicate active rows.
      const existingFailed = await client.query<{ id: string; claim_token: string }>(
        `
        UPDATE review_decisions
        SET submission_id = $2,
            reason = $3,
            reviewer_wallet = $4,
            rubric_version = $5,
            tx_status = 'PENDING',
            updated_at = clock_timestamp()
        WHERE id = (
          SELECT id
          FROM review_decisions
          WHERE commitment_address = $1
            AND action = 'RECORD_PASS'
            AND tx_status = 'FAILED'
            AND NOT EXISTS (
              SELECT 1 FROM b2b_attestations AS ba
              WHERE ba.review_decision_id = review_decisions.id
            )
          ORDER BY updated_at DESC, created_at DESC, id DESC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        )
        RETURNING id, updated_at::text AS claim_token
        `,
        [
          params.commitmentAddress,
          params.submissionId,
          params.reason,
          params.verifierWallet,
          params.rubricVersion,
        ],
      );
      if (existingFailed.rows[0]) {
        await client.query("COMMIT");
        return {
          decisionId: existingFailed.rows[0].id,
          claimToken: existingFailed.rows[0].claim_token,
        };
      }

      // 3. No prior RECORD_PASS row exists; insert a fresh PENDING claim.
      const id = randomUUID();
      const inserted = await client.query<{ id: string; claim_token: string }>(
        `
        INSERT INTO review_decisions (
          id, commitment_address, cohort_id, wallet, submission_id,
          action, outcome, reason, reviewer_wallet, rubric_version, tx_status, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, 'RECORD_PASS', 'PASS', $6, $7, $8, 'PENDING', clock_timestamp())
        RETURNING id, updated_at::text AS claim_token
        `,
        [
          id,
          params.commitmentAddress,
          params.cohortId,
          params.wallet,
          params.submissionId,
          params.reason,
          params.verifierWallet,
          params.rubricVersion,
        ],
      );
      await client.query("COMMIT");
      return {
        decisionId: inserted.rows[0].id,
        claimToken: inserted.rows[0].claim_token,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if ((error as { code?: string }).code === "23505") {
        return null;
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async markDecisionResult(
    decisionId: string,
    txStatus: "CONFIRMED" | "FAILED",
    txSignature: string | null,
    expectedClaimToken?: string,
  ): Promise<boolean> {
    if (txStatus === "CONFIRMED") {
      const result = await this.pool.query<{ id: string }>(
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
        [decisionId, txSignature],
      );
      return result.rows.length > 0;
    }

    // Never downgrade a CONFIRMED decision to FAILED, and honor claim fencing when supplied.
    const result = await this.pool.query<{ id: string }>(
      `
      UPDATE review_decisions
      SET tx_status = 'FAILED',
          updated_at = clock_timestamp()
      WHERE id = $1
        AND tx_status = 'PENDING'
        AND ($2::timestamptz IS NULL OR updated_at = $2::timestamptz)
      RETURNING id
      `,
      [decisionId, expectedClaimToken ?? null],
    );
    return result.rows.length > 0;
  }

  async recordJob(
    commitmentAddress: string,
    jobType: WorkerJobType,
    status: "CONFIRMED" | "FAILED",
    txSignature: string | null,
    lastError: string | null,
    attemptIncrement: number,
  ): Promise<void> {
    await this.pool.query(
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
}

export type AutoPassExecutionResult =
  | { outcome: "CONFIRMED"; decisionId: string; txSignature: string; attempts: number }
  | { outcome: "RECONCILED_CONFIRMED"; decisionId: string }
  | { outcome: "FAILED"; decisionId: string; error: string; attempts: number }
  | { outcome: "MENTOR_QUEUE"; item: MentorQueueItem }
  | { outcome: "SKIPPED"; reason: string };

/**
 * Evaluates a commitment's review route and, when eligible for quiz-only auto-pass,
 * submits `record_pass` via the configured verifier signer with crash-safe recovery:
 * - If a worker crashed AFTER on-chain `record_pass` succeeded (chain is FINAL/SETTLED PASS
 *   while DB still has PENDING), reconciles DB to CONFIRMED without resending.
 * - If a worker crashed BEFORE sending the tx (chain is still ACTIVE and PENDING is stale),
 *   reuses the same decision row and retries sending `record_pass`.
 */
export async function processCommitmentReview(params: {
  courseId: string;
  cohort: OnChainCohortState;
  commitment: OnChainCommitment;
  chainNow: number;
  cycleNow: Date;
  store: AutoPassStore;
  gradingConfig?: CourseGradingConfig;
  pendingStaleSeconds?: number;
  verifierWallet: string | null;
  sendRecordPass?: (receivedAtSec: number) => Promise<string>;
  retryOptions?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
  };
}): Promise<AutoPassExecutionResult> {
  const ctx = await params.store.getReviewContext(params.commitment.address);

  // Reconcile orphaned PENDING RECORD_PASS rows whenever on-chain state has already advanced.
  const pendingPass = ctx.decisions.find(
    (d) => d.action === "RECORD_PASS" && d.txStatus === "PENDING",
  );
  if (pendingPass && params.commitment.state !== "ACTIVE") {
    const chainConfirmedPass =
      (params.commitment.state === "FINAL" || params.commitment.state === "SETTLED") &&
      params.commitment.outcome === "PASS";
    if (chainConfirmedPass) {
      await params.store.markDecisionResult(pendingPass.id, "CONFIRMED", pendingPass.txSignature);
      await params.store.recordJob(
        params.commitment.address,
        "RECORD_PASS",
        "CONFIRMED",
        pendingPass.txSignature,
        null,
        1,
      );
      return { outcome: "RECONCILED_CONFIRMED", decisionId: pendingPass.id };
    }
    await params.store.markDecisionResult(pendingPass.id, "FAILED", null);
    pendingPass.txStatus = "FAILED";
  }

  const route = classifyCommitmentReviewRoute({
    courseId: params.courseId,
    cohort: params.cohort,
    commitment: params.commitment,
    chainNow: params.chainNow,
    now: params.cycleNow,
    pendingStaleSeconds: params.pendingStaleSeconds,
    submissions: ctx.submissions,
    milestones: ctx.milestones,
    decisions: ctx.decisions,
    gradingConfig: params.gradingConfig,
  });

  if (route.route === "MENTOR_QUEUE") {
    return { outcome: "MENTOR_QUEUE", item: route.item };
  }

  if (route.route === "NO_ACTION") {
    return { outcome: "SKIPPED", reason: route.reason };
  }

  if (!params.verifierWallet || !params.sendRecordPass) {
    return {
      outcome: "SKIPPED",
      reason: "Verifier signer is not configured for worker auto-pass.",
    };
  }

  if (params.verifierWallet !== params.cohort.verifier) {
    return {
      outcome: "SKIPPED",
      reason: "Configured verifier signer does not match cohort policy verifier.",
    };
  }

  const priorJob = await params.store.getJob(params.commitment.address, "RECORD_PASS");
  if (!shouldAttemptJobNow(priorJob, params.cycleNow)) {
    return { outcome: "SKIPPED", reason: "Auto-pass job is confirmed or inside retry cooldown." };
  }

  const claimed = await params.store.upsertAutoPassDecisionPending({
    commitmentAddress: params.commitment.address,
    cohortId: params.cohort.cohortId,
    wallet: params.commitment.learner,
    submissionId: route.submissionId,
    reason: route.reason,
    verifierWallet: params.verifierWallet,
    rubricVersion: route.gradingConfig.rubricVersion,
    pendingStaleSeconds: params.pendingStaleSeconds,
    now: params.cycleNow,
  });
  if (!claimed) {
    return {
      outcome: "SKIPPED",
      reason: "RECORD_PASS decision is already confirmed or claimed by another active process.",
    };
  }
  const { decisionId, claimToken } = claimed;

  const sendFn = params.sendRecordPass;
  try {
    const { value: txSignature, attempts } = await executeWithRetry(
      () => sendFn(route.receivedAtSec),
      params.retryOptions,
    );
    await params.store.markDecisionResult(decisionId, "CONFIRMED", txSignature);
    await params.store.recordJob(
      params.commitment.address,
      "RECORD_PASS",
      "CONFIRMED",
      txSignature,
      null,
      attempts,
    );
    return { outcome: "CONFIRMED", decisionId, txSignature, attempts };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const attempts = error instanceof RetryExhaustedError ? error.attempts : 1;
    const markedFailed = await params.store.markDecisionResult(
      decisionId,
      "FAILED",
      null,
      claimToken,
    );
    if (!markedFailed) {
      return {
        outcome: "SKIPPED",
        reason: "RECORD_PASS decision was already superseded or confirmed by another process.",
      };
    }
    await params.store.recordJob(
      params.commitment.address,
      "RECORD_PASS",
      "FAILED",
      null,
      message,
      attempts,
    );
    return { outcome: "FAILED", decisionId, error: message, attempts };
  }
}
