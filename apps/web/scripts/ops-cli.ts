import { createHash, randomUUID } from "node:crypto";
import { BN } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";
import { getServerConfig } from "../lib/server/config";
import { createDbPool } from "../lib/server/db";
import { loadLocalEnv } from "../lib/server/env-loader";
import {
  createSignedAnchorProgram,
  loadKeypairFromEnv,
  reconcileCohortCommitments,
  sendCloseBonusPoolV2Transaction,
  sendFinalizeBonusPoolV2Transaction,
  sendReclaimHybridCashback,
} from "../lib/server/ops-core";
import {
  type MentorQueueItem,
  PostgresAutoPassStore,
  classifyCommitmentReviewRoute,
  isFreshPendingDecision,
} from "../lib/server/review-routing";
import {
  type OnChainCommitment,
  SolanaChainClient,
  deriveBonusPoolPda,
  deriveCommitmentPda,
  deriveEnrollmentPda,
} from "../lib/server/solana";

function parseArgs(argv: string[]): { command: string; flags: Record<string, string> } {
  const [command = "help", ...rest] = argv;
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = "true";
      }
    }
  }
  return { command, flags };
}

function requireFlag(flags: Record<string, string>, name: string): string {
  const value = flags[name]?.trim();
  if (!value) {
    throw new Error(`Missing required flag --${name}`);
  }
  return value;
}

async function main() {
  await loadLocalEnv();
  const config = getServerConfig();
  const { command, flags } = parseArgs(process.argv.slice(2));

  if (command === "help" || command === "--help") {
    console.log(`Lock-In Phase A Operator & Verifier CLI

Commands:
  invite --wallet <pubkey> [--contact <handle>] [--notes "..."]
  submissions [--wallet <pubkey>]
  review-queue [--wallet <pubkey>]
  unlock-retake --wallet <pubkey> --reason "..."
  pass --wallet <pubkey> --submission <uuid> --reason "..."
  provisional-fail --wallet <pubkey> --reason "..."
  resolve-appeal --wallet <pubkey> --outcome pass|fail|cancelled --reason "..."
  cancel-incident --wallet <pubkey> --reason "..."
  pause --paused true|false
  finalize-pool
  close-pool
  reclaim-hybrid-cashback
  reconcile`);
    return;
  }

  if (!config.databaseUrl) {
    throw new Error("LOCKIN_DATABASE_URL is required.");
  }
  if (!config.cohortAddress) {
    throw new Error("LOCKIN_COHORT_ADDRESS is required.");
  }

  const pool = createDbPool(config.databaseUrl);
  const chain = new SolanaChainClient(config.rpcUrl, config.programId);

  try {
    const cohort = await chain.getCohort(config.cohortAddress);
    if (!cohort) {
      throw new Error(`Cohort ${config.cohortAddress} was not found on Solana Devnet.`);
    }

    if (command === "invite") {
      const wallet = new PublicKey(requireFlag(flags, "wallet")).toBase58();
      await pool.query(
        `
        INSERT INTO invitations (id, cohort_id, wallet, contact_handle, notes)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (cohort_id, wallet) DO UPDATE SET
          contact_handle = COALESCE(EXCLUDED.contact_handle, invitations.contact_handle),
          notes = COALESCE(EXCLUDED.notes, invitations.notes)
        `,
        [randomUUID(), cohort.cohortId, wallet, flags.contact ?? null, flags.notes ?? null],
      );
      console.log(`Recorded invitation for ${wallet} in cohort ${cohort.cohortId}.`);
      return;
    }

    if (command === "submissions") {
      const filterWallet = flags.wallet ? new PublicKey(flags.wallet).toBase58() : null;
      const result = await pool.query(
        filterWallet
          ? "SELECT id, wallet, attempt, received_at, retake_unlocked_at, quiz_score, quiz_total, quiz_passing_score, quiz_passed, artifact_url, answers_json FROM submissions WHERE cohort_id = $1 AND wallet = $2 ORDER BY received_at DESC"
          : "SELECT id, wallet, attempt, received_at, retake_unlocked_at, quiz_score, quiz_total, quiz_passing_score, quiz_passed, artifact_url, answers_json FROM submissions WHERE cohort_id = $1 ORDER BY received_at DESC",
        filterWallet ? [cohort.cohortId, filterWallet] : [cohort.cohortId],
      );
      console.log(JSON.stringify(result.rows, null, 2));
      return;
    }

    if (command === "review-queue") {
      const filterWallet = flags.wallet ? new PublicKey(flags.wallet).toBase58() : null;
      const chainNow = await chain.getChainUnixTime();
      const wallets = filterWallet
        ? [filterWallet]
        : cohort.openCourse
          ? await chain.listOpenCourseLearnerWallets(cohort.cohortAddress)
        : (
            await pool.query<{ wallet: string }>(
              `
              SELECT DISTINCT wallet FROM (
                SELECT wallet FROM invitations WHERE cohort_id = $1
                UNION
                SELECT wallet FROM commitment_snapshots WHERE cohort_id = $1
                UNION
                SELECT wallet FROM submissions WHERE cohort_id = $1
              ) AS tracked
              ORDER BY wallet ASC
              `,
              [cohort.cohortId],
            )
          ).rows.map((r) => r.wallet);

      const store = new PostgresAutoPassStore(pool);
      const queue: MentorQueueItem[] = [];
      for (const wallet of wallets) {
        const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
        if (!commitment) continue;
        const ctx = await store.getReviewContext(commitment.address);
        const route = classifyCommitmentReviewRoute({
          courseId: config.course.courseId,
          cohort,
          commitment,
          chainNow,
          submissions: ctx.submissions,
          milestones: ctx.milestones,
          decisions: ctx.decisions,
        });
        if (route.route === "MENTOR_QUEUE") {
          queue.push(route.item);
        }
      }
      console.log(JSON.stringify(queue, null, 2));
      return;
    }

    if (command === "unlock-retake") {
      const wallet = new PublicKey(requireFlag(flags, "wallet")).toBase58();
      const reason = requireFlag(flags, "reason");
      const verifier = await loadKeypairFromEnv("LOCKIN_VERIFIER_KEYPAIR");
      const commitmentPda = deriveCommitmentPda(
        new PublicKey(cohort.programId),
        new PublicKey(cohort.cohortAddress),
        new PublicKey(wallet),
      ).toBase58();

      const updated = await pool.query<{ id: string }>(
        `
        UPDATE submissions
        SET retake_unlocked_at = NOW()
        WHERE commitment_address = $1 AND attempt = 1 AND retake_unlocked_at IS NULL
        RETURNING id
        `,
        [commitmentPda],
      );
      const submissionId = updated.rows[0]?.id;
      if (!submissionId) {
        throw new Error("Attempt 1 submission not found or retake was already unlocked.");
      }

      await pool.query(
        `
        INSERT INTO review_decisions (
          id, commitment_address, cohort_id, wallet, submission_id,
          action, outcome, reason, reviewer_wallet, rubric_version, tx_status
        )
        VALUES ($1, $2, $3, $4, $5, 'MARK_RETAKE', NULL, $6, $7, $8, 'CONFIRMED')
        `,
        [
          randomUUID(),
          commitmentPda,
          cohort.cohortId,
          wallet,
          submissionId,
          reason,
          verifier.publicKey.toBase58(),
          cohort.rubricVersion,
        ],
      );
      console.log(`Unlocked retake (attempt 2) for ${wallet}.`);
      return;
    }

    if (command === "pass") {
      const wallet = new PublicKey(requireFlag(flags, "wallet")).toBase58();
      const submissionId = requireFlag(flags, "submission");
      const reason = requireFlag(flags, "reason");
      const verifier = await loadKeypairFromEnv("LOCKIN_VERIFIER_KEYPAIR");
      if (verifier.publicKey.toBase58() !== cohort.verifier) {
        throw new Error("LOCKIN_VERIFIER_KEYPAIR does not match cohort policy verifier.");
      }

      const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
      if (!commitment) throw new Error("Commitment not found on-chain.");
      if (commitment.state !== "ACTIVE") {
        throw new Error(`Commitment is in state ${commitment.state}, not ACTIVE.`);
      }

      const subRes = await pool.query<{ received_at: Date | string }>(
        "SELECT received_at FROM submissions WHERE id = $1 AND commitment_address = $2",
        [submissionId, commitment.address],
      );
      const subRow = subRes.rows[0];
      if (!subRow) throw new Error("Submission not found for this commitment.");

      const receivedAtSec = Math.floor(new Date(subRow.received_at).getTime() / 1000);
      if (receivedAtSec < commitment.lockedAt || receivedAtSec >= commitment.cutoffAt) {
        throw new Error(
          `Submission receivedAt (${receivedAtSec}) is outside [${commitment.lockedAt}, ${commitment.cutoffAt}).`,
        );
      }

      const store = new PostgresAutoPassStore(pool);
      const existingCtx = await store.getReviewContext(commitment.address);
      const nowMs = Date.now();
      const blockingPass = existingCtx.decisions.find(
        (d) =>
          d.action === "RECORD_PASS" &&
          (d.txStatus === "CONFIRMED" || isFreshPendingDecision(d, nowMs)),
      );
      if (blockingPass) {
        throw new Error(
          `A RECORD_PASS decision (${blockingPass.id}) is already ${blockingPass.txStatus} for this commitment.`,
        );
      }

      const claimed = await store.upsertAutoPassDecisionPending({
        commitmentAddress: commitment.address,
        cohortId: cohort.cohortId,
        wallet,
        submissionId,
        reason,
        verifierWallet: verifier.publicKey.toBase58(),
        rubricVersion: cohort.rubricVersion,
      });
      if (!claimed) {
        throw new Error(
          "A RECORD_PASS decision is already CONFIRMED or actively claimed by another process for this commitment.",
        );
      }
      const { decisionId, claimToken } = claimed;

      const { program } = createSignedAnchorProgram(config.rpcUrl, verifier, cohort.programId);
      const policyPubkey = new PublicKey(cohort.cohortAddress);
      const commitmentPubkey = new PublicKey(commitment.address);
      const isV2 = cohort.policyVersion === "v2";
      let txSig: string;
      try {
        txSig = isV2
          ? await program.methods
              .recordPassV2(new BN(receivedAtSec))
              .accountsStrict({
                verifier: verifier.publicKey,
                policy: policyPubkey,
                commitment: commitmentPubkey,
                bonusPool: deriveBonusPoolPda(program.programId, policyPubkey),
              })
              .rpc()
          : await program.methods
              .recordPass(new BN(receivedAtSec))
              .accountsStrict({
                verifier: verifier.publicKey,
                policy: policyPubkey,
                commitment: commitmentPubkey,
              })
              .rpc();
      } catch (error) {
        await store.markDecisionResult(decisionId, "FAILED", null, claimToken);
        throw error;
      }

      await store.markDecisionResult(decisionId, "CONFIRMED", txSig);
      await pool.query(
        `
        UPDATE milestone_progress
        SET status = 'PASSED', updated_at = NOW()
        WHERE commitment_address = $1 AND milestone_kind = 'ARTIFACT'
        `,
        [commitment.address],
      );
      console.log(`Recorded PASS for ${wallet}. Signature: ${txSig}`);
      return;
    }

    if (command === "provisional-fail") {
      const wallet = new PublicKey(requireFlag(flags, "wallet")).toBase58();
      const reason = requireFlag(flags, "reason");
      const verifier = await loadKeypairFromEnv("LOCKIN_VERIFIER_KEYPAIR");
      if (verifier.publicKey.toBase58() !== cohort.verifier) {
        throw new Error("LOCKIN_VERIFIER_KEYPAIR does not match cohort policy verifier.");
      }

      const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
      if (!commitment) throw new Error("Commitment not found on-chain.");

      // Always persist the learner-facing reason BEFORE publishing provisional fail on-chain.
      const decisionId = randomUUID();
      await pool.query(
        `
        INSERT INTO review_decisions (
          id, commitment_address, cohort_id, wallet, submission_id,
          action, outcome, reason, reviewer_wallet, rubric_version, tx_status
        )
        VALUES ($1, $2, $3, $4, NULL, 'RECORD_PROVISIONAL_FAIL', NULL, $5, $6, $7, 'PENDING')
        `,
        [
          decisionId,
          commitment.address,
          cohort.cohortId,
          wallet,
          reason,
          verifier.publicKey.toBase58(),
          cohort.rubricVersion,
        ],
      );

      const { program } = createSignedAnchorProgram(config.rpcUrl, verifier, cohort.programId);
      const isV2 = cohort.policyVersion === "v2";
      const txSig = isV2
        ? await program.methods
            .recordProvisionalFailV2()
            .accountsStrict({
              verifier: verifier.publicKey,
              policy: new PublicKey(cohort.cohortAddress),
              commitment: new PublicKey(commitment.address),
            })
            .rpc()
        : await program.methods
            .recordProvisionalFail()
            .accountsStrict({
              verifier: verifier.publicKey,
              policy: new PublicKey(cohort.cohortAddress),
              commitment: new PublicKey(commitment.address),
            })
            .rpc();

      await pool.query(
        "UPDATE review_decisions SET tx_signature = $1, tx_status = 'CONFIRMED' WHERE id = $2",
        [txSig, decisionId],
      );
      console.log(`Recorded PROVISIONAL_FAIL for ${wallet}. Signature: ${txSig}`);
      return;
    }

    if (command === "resolve-appeal") {
      const wallet = new PublicKey(requireFlag(flags, "wallet")).toBase58();
      const rawOutcome = requireFlag(flags, "outcome").toLowerCase();
      const reason = requireFlag(flags, "reason");
      const reviewer = await loadKeypairFromEnv("LOCKIN_REVIEWER_KEYPAIR");

      if (reviewer.publicKey.toBase58() !== cohort.appealReviewer) {
        throw new Error("LOCKIN_REVIEWER_KEYPAIR does not match cohort policy appealReviewer.");
      }
      if (reviewer.publicKey.toBase58() === cohort.verifier) {
        throw new Error("Appeal reviewer must differ from the initial verifier.");
      }

      const anchorOutcome =
        rawOutcome === "pass"
          ? { pass: {} }
          : rawOutcome === "fail"
            ? { fail: {} }
            : rawOutcome === "cancelled"
              ? { cancelled: {} }
              : null;
      if (!anchorOutcome) {
        throw new Error("--outcome must be pass, fail, or cancelled.");
      }

      const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
      if (!commitment) throw new Error("Commitment not found on-chain.");

      const decisionId = randomUUID();
      await pool.query(
        `
        INSERT INTO review_decisions (
          id, commitment_address, cohort_id, wallet, submission_id,
          action, outcome, reason, reviewer_wallet, rubric_version, tx_status
        )
        VALUES ($1, $2, $3, $4, NULL, 'RESOLVE_APPEAL', $5, $6, $7, $8, 'PENDING')
        `,
        [
          decisionId,
          commitment.address,
          cohort.cohortId,
          wallet,
          rawOutcome.toUpperCase(),
          reason,
          reviewer.publicKey.toBase58(),
          cohort.rubricVersion,
        ],
      );

      const { program } = createSignedAnchorProgram(config.rpcUrl, reviewer, cohort.programId);
      const policyPubkey = new PublicKey(cohort.cohortAddress);
      const commitmentPubkey = new PublicKey(commitment.address);
      const isV2 = cohort.policyVersion === "v2";
      const txSig = isV2
        ? await program.methods
            .resolveAppealV2(anchorOutcome)
            .accountsStrict({
              reviewer: reviewer.publicKey,
              policy: policyPubkey,
              commitment: commitmentPubkey,
              bonusPool: deriveBonusPoolPda(program.programId, policyPubkey),
            })
            .rpc()
        : await program.methods
            .resolveAppeal(anchorOutcome)
            .accountsStrict({
              reviewer: reviewer.publicKey,
              policy: policyPubkey,
              commitment: commitmentPubkey,
            })
            .rpc();

      await pool.query(
        "UPDATE review_decisions SET tx_signature = $1, tx_status = 'CONFIRMED' WHERE id = $2",
        [txSig, decisionId],
      );
      console.log(`Resolved appeal (${rawOutcome.toUpperCase()}) for ${wallet}. Signature: ${txSig}`);
      return;
    }

    if (command === "cancel-incident") {
      const wallet = new PublicKey(requireFlag(flags, "wallet")).toBase58();
      const reason = requireFlag(flags, "reason");
      const operator = await loadKeypairFromEnv("LOCKIN_OPERATOR_KEYPAIR");
      if (operator.publicKey.toBase58() !== cohort.operator) {
        throw new Error("LOCKIN_OPERATOR_KEYPAIR does not match cohort policy operator.");
      }

      const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
      if (!commitment) throw new Error("Commitment not found on-chain.");

      const decisionId = randomUUID();
      await pool.query(
        `
        INSERT INTO review_decisions (
          id, commitment_address, cohort_id, wallet, submission_id,
          action, outcome, reason, reviewer_wallet, rubric_version, tx_status
        )
        VALUES ($1, $2, $3, $4, NULL, 'CANCEL_INCIDENT', 'CANCELLED', $5, $6, $7, 'PENDING')
        `,
        [
          decisionId,
          commitment.address,
          cohort.cohortId,
          wallet,
          reason,
          operator.publicKey.toBase58(),
          cohort.rubricVersion,
        ],
      );

      const { program } = createSignedAnchorProgram(config.rpcUrl, operator, cohort.programId);
      const isV2 = cohort.policyVersion === "v2";
      const reasonHash = [...createHash("sha256").update(reason, "utf8").digest()];
      const txSig = isV2
        ? await program.methods
            .cancelIncidentV2(reasonHash)
            .accountsStrict({
              operator: operator.publicKey,
              policy: new PublicKey(cohort.cohortAddress),
              commitment: new PublicKey(commitment.address),
            })
            .rpc()
        : await program.methods
            .cancelIncident()
            .accountsStrict({
              operator: operator.publicKey,
              policy: new PublicKey(cohort.cohortAddress),
              commitment: new PublicKey(commitment.address),
            })
            .rpc();

      await pool.query(
        "UPDATE review_decisions SET tx_signature = $1, tx_status = 'CONFIRMED' WHERE id = $2",
        [txSig, decisionId],
      );
      console.log(`Cancelled commitment for incident (${wallet}). Signature: ${txSig}`);
      return;
    }

    if (command === "pause") {
      const paused = requireFlag(flags, "paused") === "true";
      const operator = await loadKeypairFromEnv("LOCKIN_OPERATOR_KEYPAIR");
      const { program } = createSignedAnchorProgram(config.rpcUrl, operator, cohort.programId);
      const policyPubkey = new PublicKey(cohort.cohortAddress);
      const enrollmentPubkey = deriveEnrollmentPda(program.programId, policyPubkey);
      const isV2 = cohort.policyVersion === "v2";
      const txSig = isV2
        ? await program.methods
            .setEnrollmentPausedV2(paused)
            .accountsStrict({
              operator: operator.publicKey,
              policy: policyPubkey,
              enrollment: enrollmentPubkey,
            })
            .rpc()
        : await program.methods
            .setEnrollmentPaused(paused)
            .accountsStrict({
              operator: operator.publicKey,
              policy: policyPubkey,
              enrollment: enrollmentPubkey,
            })
            .rpc();
      console.log(`Set enrollmentPaused=${paused}. Signature: ${txSig}`);
      return;
    }

    if (command === "finalize-pool") {
      if (cohort.policyVersion !== "v2") {
        throw new Error("Cohort uses v1 policy without a bonus pool.");
      }
      const signer = process.env.LOCKIN_RELAYER_KEYPAIR
        ? await loadKeypairFromEnv("LOCKIN_RELAYER_KEYPAIR")
        : await loadKeypairFromEnv("LOCKIN_OPERATOR_KEYPAIR");
      const { program, provider } = createSignedAnchorProgram(
        config.rpcUrl,
        signer,
        cohort.programId,
      );
      const txSig = await sendFinalizeBonusPoolV2Transaction(program, provider, cohort);
      console.log(`Finalized v2 bonus pool for cohort ${cohort.cohortId}. Signature: ${txSig}`);
      return;
    }

    if (command === "close-pool") {
      if (cohort.policyVersion !== "v2") {
        throw new Error("Cohort uses v1 policy without a bonus pool.");
      }
      const signer = process.env.LOCKIN_RELAYER_KEYPAIR
        ? await loadKeypairFromEnv("LOCKIN_RELAYER_KEYPAIR")
        : await loadKeypairFromEnv("LOCKIN_OPERATOR_KEYPAIR");
      const { program, provider } = createSignedAnchorProgram(
        config.rpcUrl,
        signer,
        cohort.programId,
      );
      const txSig = await sendCloseBonusPoolV2Transaction(program, provider, cohort);
      console.log(`Closed v2 bonus pool for cohort ${cohort.cohortId}. Signature: ${txSig}`);
      return;
    }

    if (command === "reclaim-hybrid-cashback") {
      const signer = process.env.LOCKIN_RELAYER_KEYPAIR
        ? await loadKeypairFromEnv("LOCKIN_RELAYER_KEYPAIR")
        : await loadKeypairFromEnv("LOCKIN_OPERATOR_KEYPAIR");
      const { program, provider } = createSignedAnchorProgram(
        config.rpcUrl,
        signer,
        cohort.programId,
      );
      const signature = await sendReclaimHybridCashback(program, provider, cohort);
      console.log(`Returned unused sponsor cashback for ${cohort.cohortId}. Signature: ${signature}`);
      return;
    }

    if (command === "reconcile") {
      const wallets = cohort.openCourse
        ? await chain.listOpenCourseLearnerWallets(cohort.cohortAddress)
        : (await pool.query<{ wallet: string }>(
        "SELECT wallet FROM invitations WHERE cohort_id = $1",
        [cohort.cohortId],
      )).rows.map(({ wallet }) => wallet);
      const commitments: OnChainCommitment[] = [];
      for (const wallet of wallets) {
        const { commitment } = await chain.getPermitAndCommitment(cohort.cohortAddress, wallet);
        if (commitment) commitments.push(commitment);
      }
      const summary = reconcileCohortCommitments(commitments);
      console.log(
        JSON.stringify(
          {
            policyVersion: cohort.policyVersion ?? "v1",
            ...summary,
            totalPrincipal: summary.totalPrincipal.toString(),
            totalRefund: summary.totalRefund.toString(),
            totalSlash: summary.totalSlash.toString(),
            ...(cohort.v2
              ? {
                  bonusPool: {
                    address: cohort.v2.bonusPool.address,
                    status: cohort.v2.bonusPool.status,
                    settledCount: cohort.v2.bonusPool.settledCount,
                    passingStakeTotal: cohort.v2.bonusPool.passingStakeTotal.toString(),
                    slashRecorded: cohort.v2.bonusPool.slashRecorded.toString(),
                    feeAmount: cohort.v2.bonusPool.feeAmount.toString(),
                    bonusBudget: cohort.v2.bonusPool.bonusBudget.toString(),
                    bonusPaid: cohort.v2.bonusPool.bonusPaid.toString(),
                  },
                }
              : {}),
          },
          null,
          2,
        ),
      );
      if (summary.mismatchCommitments.length > 0) {
        process.exitCode = 1;
      }
      return;
    }

    throw new Error(`Unknown command "${command}". Run with --help to list commands.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("ops-cli error:", error);
  process.exit(1);
});
