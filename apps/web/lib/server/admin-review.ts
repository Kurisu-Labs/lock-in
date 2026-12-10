import { randomUUID } from "node:crypto";
import { BN, utils } from "@anchor-lang/core";
import { Connection, type Keypair, PublicKey, Transaction } from "@solana/web3.js";
import type { Pool } from "pg";
import type { components } from "../generated/phase-a";
import { getServerConfig } from "./config";
import { isValidUuid, toRfc3339Seconds } from "./crypto";
import { acquireCommitmentLock, getDbPool, type Queryable, withTransaction } from "./db";
import { createSignedAnchorProgram } from "./ops-core";
import {
  type ClassifyReviewRouteInput,
  type MentorQueueReason,
  PostgresAutoPassStore,
  classifyCommitmentReviewRoute,
} from "./review-routing";
import {
  type OnChainCohortState,
  type OnChainCommitment,
  type SolanaChainClient,
  deriveBonusPoolPda,
  deriveCommitmentPda,
  getSolanaChainClient,
} from "./solana";

const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const REVIEW_PAGE_SIZE = 24;
const WORKER_BATCH_SIZE = 10;

type AdminReviewAction = components["schemas"]["AdminReviewAction"];
type ReviewItem = components["schemas"]["AdminReviewItem"];
type ActionStatus = NonNullable<ReviewItem["actionStatus"]>;
type ReviewContext = Awaited<ReturnType<typeof PostgresAutoPassStore.readReviewContext>>;
type ReviewTarget = {
  pool: Pool;
  chain: SolanaChainClient;
  cohort: OnChainCohortState;
  courseId: string;
};

const queueReasons: Record<MentorQueueReason, string> = {
  ARTIFACT_REVIEW_REQUIRED: "Artifact needs mentor review.",
  QUIZ_BELOW_THRESHOLD: "Quiz did not meet the passing score.",
  NO_SUBMISSION_PAST_CUTOFF: "No eligible submission before cutoff.",
  APPEAL_REVIEW_REQUIRED: "Appeal needs mentor review.",
};

export function reviewPublicKey(value: string): string | null {
  if (value.length < 32 || value.length > 44) return null;
  try {
    return new PublicKey(value).toBase58();
  } catch {
    return null;
  }
}

export function parseAdminReviewAction(body: unknown): {
  action: AdminReviewAction;
  reason: string;
  submissionId?: string;
} | null {
  if (typeof body !== "object" || body === null) return null;
  const { action, reason, submissionId } = body as Record<string, unknown>;
  if (action !== "PASS" && action !== "UNLOCK_RETAKE" && action !== "PROVISIONAL_FAIL") return null;
  if (Object.keys(body).length !== (action === "PASS" ? 3 : 2)) return null;
  if (action === "PASS" && !isValidUuid(submissionId)) return null;
  if (typeof reason !== "string") return null;
  const trimmed = reason.trim();
  if (!trimmed || Array.from(trimmed).length > 500 || trimmed.includes("\0")) return null;
  return action === "PASS" && typeof submissionId === "string"
    ? { action, reason: trimmed, submissionId }
    : { action, reason: trimmed };
}

export async function getAdminReviewTarget(): Promise<ReviewTarget | null> {
  const config = getServerConfig();
  if (config.mode !== "live" || !config.cohortAddress) return null;
  const connection = new Connection(config.rpcUrl, "confirmed");
  if (await connection.getGenesisHash() !== DEVNET_GENESIS_HASH) return null;
  const chain = getSolanaChainClient(config.rpcUrl, config.programId);
  const cohort = await chain.getCohort(config.cohortAddress);
  if (!cohort) return null;
  return { pool: getDbPool(), chain, cohort, courseId: config.course.courseId };
}

export function getAdminReviewEligibility(input: ClassifyReviewRouteInput) {
  const route = classifyCommitmentReviewRoute(input);
  const { commitment, chainNow } = input;
  const actions: AdminReviewAction[] = [];
  if (
    route.route === "MENTOR_QUEUE" &&
    commitment.state === "ACTIVE" &&
    chainNow < commitment.reviewDueAt
  ) {
    if (route.item.queueReason === "ARTIFACT_REVIEW_REQUIRED") actions.push("PASS");
    if (chainNow >= commitment.cutoffAt) {
      actions.push("PROVISIONAL_FAIL");
    } else if (
      route.item.suggestedAction === "unlock_retake_or_fail" &&
      route.item.latestSubmission?.attempt === 1 &&
      commitment.withdrawnAt === null
    ) {
      actions.push("UNLOCK_RETAKE");
    }
  }
  return { route, actions };
}

async function readJobStatus(
  db: Queryable,
  cohortAddress: string,
  commitmentAddress: string,
): Promise<ActionStatus | null> {
  const result = await db.query<{ status: ActionStatus }>(
    `SELECT status FROM admin_review_jobs
     WHERE cohort_address = $1 AND commitment_address = $2`,
    [cohortAddress, commitmentAddress],
  );
  return result.rows[0]?.status ?? null;
}

function buildReviewItem(
  target: ReviewTarget,
  commitment: OnChainCommitment,
  chainNow: number,
  context: ReviewContext,
  actionStatus: ActionStatus | null,
): ReviewItem | null {
  const { route, actions } = getAdminReviewEligibility({ ...target, commitment, chainNow, ...context });
  if (route.route !== "MENTOR_QUEUE" && !actionStatus) return null;

  const latest = route.route === "MENTOR_QUEUE"
    ? route.item.latestSubmission
    : context.submissions.at(-1);
  let reason = "Review decision could not be confirmed.";
  if (actionStatus === "QUEUED") reason = "Review decision is queued.";
  if (actionStatus === "CONFIRMED") reason = "Review decision transaction confirmed.";
  if (route.route === "MENTOR_QUEUE" && (!actionStatus || route.item.queueReason === "APPEAL_REVIEW_REQUIRED")) {
    reason = route.item.queueReason === "QUIZ_BELOW_THRESHOLD" && route.item.latestSubmission?.quizPassed
      ? "Submission needs mentor review."
      : queueReasons[route.item.queueReason];
  }

  return {
    wallet: commitment.learner,
    commitmentAddress: commitment.address,
    state: commitment.state,
    reason,
    cutoffAt: toRfc3339Seconds(commitment.cutoffAt),
    reviewDueAt: toRfc3339Seconds(commitment.reviewDueAt),
    score: latest?.quizScore ?? null,
    total: latest?.quizTotal ?? null,
    submissionId: latest?.id ?? null,
    artifactUrl: latest?.artifactUrl ?? null,
    actions: actionStatus ? [] : actions,
    actionStatus,
  };
}

export async function listAdminReviews(
  target: ReviewTarget,
  cursor: string | null,
): Promise<components["schemas"]["AdminReviewQueue"]> {
  const { cohort, chain, pool } = target;
  const [chainNow, wallets] = await Promise.all([
    chain.getChainUnixTime(true),
    cohort.openCourse
      ? chain.listOpenCourseLearnerWallets(cohort.cohortAddress).then((learners) =>
          learners.filter((wallet) => cursor === null || wallet > cursor)
            .sort()
            .slice(0, REVIEW_PAGE_SIZE + 1),
        )
      : pool.query<{ wallet: string }>(
          `SELECT wallet FROM (
             SELECT wallet FROM invitations WHERE cohort_id = $1
             UNION
             SELECT wallet FROM commitment_snapshots WHERE cohort_id = $1
             UNION
             SELECT wallet FROM submissions WHERE cohort_id = $1
           ) AS tracked
           WHERE $2::text IS NULL OR wallet COLLATE "C" > $2
           ORDER BY wallet COLLATE "C"
           LIMIT $3`,
          [cohort.cohortId, cursor, REVIEW_PAGE_SIZE + 1],
        ).then((result) => result.rows.map((row) => row.wallet)),
  ]);

  const page = wallets.slice(0, REVIEW_PAGE_SIZE);
  const items: ReviewItem[] = [];
  for (let start = 0; start < page.length; start += 4) {
    const batch = await Promise.all(page.slice(start, start + 4).map(async (wallet) => {
      const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet, true);
      if (!commitment) return null;
      const [context, actionStatus] = await Promise.all([
        PostgresAutoPassStore.readReviewContext(pool, commitment.address),
        readJobStatus(pool, cohort.cohortAddress, commitment.address),
      ]);
      return buildReviewItem(target, commitment, chainNow, context, actionStatus);
    }));
    for (const item of batch) {
      if (item) items.push(item);
    }
  }

  return {
    cohortAddress: cohort.cohortAddress,
    items,
    nextCursor: wallets.length > REVIEW_PAGE_SIZE ? page.at(-1) ?? null : null,
  };
}

export async function applyAdminReviewAction(
  target: ReviewTarget,
  wallet: string,
  adminId: string,
  action: AdminReviewAction,
  reason: string,
  reviewedSubmissionId?: string,
): Promise<"APPLIED" | "QUEUED" | "UNAVAILABLE" | "NOT_FOUND"> {
  const { pool, chain, cohort } = target;
  const commitmentAddress = deriveCommitmentPda(
    new PublicKey(cohort.programId),
    new PublicKey(cohort.cohortAddress),
    new PublicKey(wallet),
  ).toBase58();

  return withTransaction(pool, async (client) => {
    await acquireCommitmentLock(client, commitmentAddress);
    const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet, true);
    if (!commitment || commitment.address !== commitmentAddress) return "NOT_FOUND";
    const context = await PostgresAutoPassStore.readReviewContext(client, commitmentAddress);
    const chainNow = await chain.getChainUnixTime(true);
    const { route, actions } = getAdminReviewEligibility({
      ...target,
      commitment,
      chainNow,
      ...context,
    });
    if (route.route !== "MENTOR_QUEUE" || !actions.includes(action)) return "UNAVAILABLE";
    if (await readJobStatus(client, cohort.cohortAddress, commitmentAddress)) return "UNAVAILABLE";

    const submissionId = route.item.latestSubmission?.id;
    if (action === "PASS" && (!submissionId || reviewedSubmissionId !== submissionId)) return "UNAVAILABLE";

    if (action !== "UNLOCK_RETAKE") {
      await client.query(
        `INSERT INTO admin_review_jobs (
           commitment_address, cohort_address, cohort_id, decision_id, learner_wallet, admin_user_id, reason,
           action, reviewed_submission_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          commitmentAddress, cohort.cohortAddress, cohort.cohortId, randomUUID(), wallet, adminId, reason,
          action, action === "PASS" ? submissionId : null,
        ],
      );
      return "QUEUED";
    }

    if (!submissionId) return "UNAVAILABLE";
    const unlocked = await client.query(
      `UPDATE submissions SET retake_unlocked_at = NOW()
       WHERE id = $1 AND commitment_address = $2 AND attempt = 1 AND retake_unlocked_at IS NULL`,
      [submissionId, commitmentAddress],
    );
    if (!unlocked.rowCount) return "UNAVAILABLE";

    await client.query(
      `INSERT INTO review_decisions (
         id, commitment_address, cohort_id, wallet, submission_id,
         action, reason, admin_user_id, rubric_version, tx_status
       ) VALUES ($1, $2, $3, $4, $5, 'MARK_RETAKE', $6, $7, $8, 'CONFIRMED')`,
      [randomUUID(), commitmentAddress, cohort.cohortId, wallet, submissionId, reason, adminId, cohort.rubricVersion],
    );
    return "APPLIED";
  });
}

interface ReviewJob {
  commitment_address: string;
  decision_id: string;
  learner_wallet: string;
  action: "PASS" | "PROVISIONAL_FAIL";
  reviewed_submission_id: string | null;
  signed_transaction: Buffer | null;
  signed_signature: string | null;
  last_valid_block_height: string | null;
}

async function lockPendingJob(
  db: Queryable,
  cohort: OnChainCohortState,
  commitmentAddress: string,
): Promise<ReviewJob | null> {
  const result = await db.query<ReviewJob>(
    `SELECT commitment_address, decision_id, learner_wallet, action, reviewed_submission_id, signed_transaction,
            signed_signature, last_valid_block_height
     FROM admin_review_jobs
     WHERE cohort_address = $1 AND commitment_address = $2 AND cohort_id = $3 AND status = 'QUEUED'
     FOR UPDATE SKIP LOCKED`,
    [cohort.cohortAddress, commitmentAddress, cohort.cohortId],
  );
  return result.rows[0] ?? null;
}

async function finishJob(
  db: Queryable,
  decisionId: string,
  status: "CONFIRMED" | "FAILED",
  rubricVersion: string,
) {
  await db.query(
    `UPDATE admin_review_jobs SET status = $2, updated_at = NOW()
     WHERE decision_id = $1 AND status = 'QUEUED'`,
    [decisionId, status],
  );
  if (status === "CONFIRMED") {
    await db.query(
      `INSERT INTO review_decisions (
         id, commitment_address, cohort_id, wallet, submission_id, action, outcome, reason, reviewer_wallet,
         rubric_version, tx_signature, tx_status, admin_user_id
       )
       SELECT decision_id, commitment_address, cohort_id, learner_wallet, reviewed_submission_id,
              CASE WHEN action = 'PASS' THEN 'RECORD_PASS' ELSE 'RECORD_PROVISIONAL_FAIL' END,
              CASE WHEN action = 'PASS' THEN 'PASS' ELSE NULL END, reason, signed_verifier_wallet,
              $2, signed_signature, 'CONFIRMED', admin_user_id
       FROM admin_review_jobs
       WHERE decision_id = $1 AND status = 'CONFIRMED'`,
      [decisionId, rubricVersion],
    );
  }
}

type SignedProgram = ReturnType<typeof createSignedAnchorProgram>;

async function prepareJob(
  target: ReviewTarget,
  commitmentAddress: string,
  verifier: Keypair,
  signedProgram: SignedProgram,
): Promise<"FAILED" | null> {
  const { pool, cohort, chain } = target;
  return withTransaction(pool, async (client) => {
    await acquireCommitmentLock(client, commitmentAddress);
    const job = await lockPendingJob(client, cohort, commitmentAddress);
    if (!job || job.signed_signature) return null;

    const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, job.learner_wallet, true);
    if (!commitment || commitment.address !== job.commitment_address) {
      await finishJob(client, job.decision_id, "FAILED", cohort.rubricVersion);
      return "FAILED";
    }

    const context = await PostgresAutoPassStore.readReviewContext(client, job.commitment_address);
    const chainNow = await chain.getChainUnixTime(true);
    const { route, actions } = getAdminReviewEligibility({
      ...target,
      commitment,
      chainNow,
      ...context,
    });
    const submission = route.route === "MENTOR_QUEUE" ? route.item.latestSubmission : null;
    const reviewedAt = job.action === "PASS" && submission && job.reviewed_submission_id === submission.id
      ? new BN(Math.floor(Date.parse(submission.receivedAt) / 1000))
      : null;
    if (!actions.includes(job.action) || (job.action === "PASS" && !reviewedAt)) {
      await finishJob(client, job.decision_id, "FAILED", cohort.rubricVersion);
      return "FAILED";
    }

    const { program, connection } = signedProgram;
    const accounts = {
      verifier: verifier.publicKey,
      policy: new PublicKey(cohort.cohortAddress),
      commitment: new PublicKey(commitment.address),
    };
    const instruction = reviewedAt
      ? cohort.policyVersion === "v2"
        ? await program.methods.recordPassV2(reviewedAt).accountsStrict({
            ...accounts,
            bonusPool: deriveBonusPoolPda(new PublicKey(cohort.programId), accounts.policy),
          }).instruction()
        : await program.methods.recordPass(reviewedAt).accountsStrict(accounts).instruction()
      : cohort.policyVersion === "v2"
        ? await program.methods.recordProvisionalFailV2().accountsStrict(accounts).instruction()
        : await program.methods.recordProvisionalFail().accountsStrict(accounts).instruction();
    const latestBlock = await connection.getLatestBlockhash("confirmed");
    const transaction = new Transaction({ feePayer: verifier.publicKey, ...latestBlock });
    transaction.add(instruction);
    transaction.sign(verifier);
    if (!transaction.signature) throw new Error("Review transaction has no verifier signature.");

    await client.query(
      `UPDATE admin_review_jobs
       SET signed_transaction = $2, signed_signature = $3, last_valid_block_height = $4,
           signed_verifier_wallet = $5, updated_at = NOW()
       WHERE decision_id = $1`,
      [
        job.decision_id, transaction.serialize(), utils.bytes.bs58.encode(transaction.signature),
        latestBlock.lastValidBlockHeight, verifier.publicKey.toBase58(),
      ],
    );
    return null;
  });
}

export async function observeAdminReviewTransaction(
  rpc: Pick<Connection, "getSignatureStatuses" | "getBlockHeight" | "sendRawTransaction">,
  signature: string,
  transaction: Buffer,
  lastValidBlockHeight: number,
): Promise<"CONFIRMED" | "FAILED" | "QUEUED"> {
  const readStatus = async () => {
    const result = await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true });
    const status = result.value[0];
    if (!status || status.confirmationStatus === "processed") return null;
    if (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized") {
      return status.err ? "FAILED" as const : "CONFIRMED" as const;
    }
    return null;
  };

  const status = await readStatus();
  if (status) return status;

  if (await rpc.getBlockHeight("finalized") > lastValidBlockHeight) {
    return (await readStatus()) ?? "FAILED";
  }

  await rpc.sendRawTransaction(transaction, { maxRetries: 0, preflightCommitment: "confirmed" });
  return "QUEUED";
}

async function broadcastJob(
  target: ReviewTarget,
  connection: Connection,
  commitmentAddress: string,
): Promise<"CONFIRMED" | "FAILED" | null> {
  return withTransaction(target.pool, async (client) => {
    const job = await lockPendingJob(client, target.cohort, commitmentAddress);
    if (!job?.signed_signature || !job.signed_transaction || !job.last_valid_block_height) return null;

    const status = await observeAdminReviewTransaction(
      connection,
      job.signed_signature,
      job.signed_transaction,
      Number(job.last_valid_block_height),
    ).catch(() => {
      console.warn("[worker] Admin review transaction status is still uncertain.", commitmentAddress);
      return "QUEUED" as const;
    });
    if (status === "QUEUED") {
      await client.query("UPDATE admin_review_jobs SET updated_at = NOW() WHERE decision_id = $1", [job.decision_id]);
      return null;
    }

    await finishJob(client, job.decision_id, status, target.cohort.rubricVersion);
    return status;
  });
}

export async function processAdminReviewJobs(
  target: ReviewTarget & { rpcUrl: string; verifier: Keypair | null },
): Promise<{ confirmed: number; failed: number }> {
  const { pool, cohort, rpcUrl, verifier } = target;
  const isMatchingVerifier = verifier?.publicKey.toBase58() === cohort.verifier;
  const jobs = await pool.query<{ commitment_address: string; signed_signature: string | null }>(
    `SELECT commitment_address, signed_signature
     FROM admin_review_jobs
     WHERE cohort_address = $1 AND cohort_id = $2 AND status = 'QUEUED'
       AND ($3 OR signed_signature IS NOT NULL)
     ORDER BY updated_at, commitment_address
     LIMIT $4`,
    [cohort.cohortAddress, cohort.cohortId, isMatchingVerifier, WORKER_BATCH_SIZE],
  );
  const summary = { confirmed: 0, failed: 0 };
  if (!jobs.rows.length) return summary;

  const signer = isMatchingVerifier ? verifier : null;
  const signedProgram = signer ? createSignedAnchorProgram(rpcUrl, signer, cohort.programId) : null;
  const connection = signedProgram?.connection ?? new Connection(rpcUrl, "confirmed");
  if (await connection.getGenesisHash() !== DEVNET_GENESIS_HASH) {
    throw new Error("Admin review worker requires Solana Devnet.");
  }

  for (const job of jobs.rows) {
    try {
      // Commit the signature before broadcasting so recovery always checks the same transaction.
      const failedToPrepare = !job.signed_signature && signer && signedProgram
        ? await prepareJob(target, job.commitment_address, signer, signedProgram)
        : null;
      const result = failedToPrepare ?? await broadcastJob(target, connection, job.commitment_address);
      if (result === "CONFIRMED") summary.confirmed++;
      if (result === "FAILED") summary.failed++;
    } catch {
      console.warn("[worker] Admin review job is still queued.", job.commitment_address);
    }
  }
  return summary;
}
