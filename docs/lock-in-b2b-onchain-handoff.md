# Handoff: execute B2B signed results on-chain

**Owner:** the agent picking this up, working for Arya.
**Next in line:** once this lands, Arya builds the partner console in `apps/protocol` (`/console`), which reads the records this work produces.
**Repository:** `Kurisu-Labs/lock-in`, branch from the latest `main`.

## Goal

A signed attestation that Lock-In accepts at `POST /v1/internal/b2b/attestations` must end as a confirmed on-chain verifier decision on Solana Devnet, executed by the worker that holds the verifier key. The web app must never hold that key.

Today the route always returns 503, and nothing executes accepted decisions. When this is done, the Protocol docs can drop the "returns 503" warning, and the console can show each partner's results with their transaction status.

## Read first

- [B4-01 attestation contract](lock-in-b4-01-b2b-attestation-contract.md): payload, signed bytes, validation order, replay rules, revocation.
- [B4-03 integrator guide and Phase C notes](lock-in-b4-03-b2b-integrator-guide-and-phase-c-notes.md): section 3 lists this work as remaining.
- [Protocol site handoff](lock-in-protocol-site-handoff.md) (in PR #46): the console waits for this integration.
- [Program handoff](program-a1.md) and the instruction rules in `programs/lock-in/src/state.rs`.

## Current state on `main`

| Piece | Where | State |
| --- | --- | --- |
| Route | `apps/web/app/v1/internal/b2b/attestations/route.ts` | Hard-coded 503. The live dependency builder and the internal API key check were removed in commit `77da916`. Recover them from `git show 77da916 -- apps/web/lib/server/b2b-verifier.ts`. |
| Verifier | `apps/web/lib/server/b2b-verifier.ts` | `verifyAndRecordB2bAttestation` validates shape, issuer, Ed25519 signature, cluster, expiry, replay, issuer scope, and on-chain commitment binding. It then reserves a `review_decisions` row (`tx_status = 'PENDING'`, `reason = "[b2b:<issuerId>] ..."`) plus a `b2b_attestations` row, and calls `deps.executor.executeDecision`. The old live executor only returned `PENDING`. |
| Storage | `apps/web/db/migrations/001`, `004`, `005`, `007` | `review_decisions` (action, outcome, reason, tx_status, tx_signature, updated_at) and `b2b_attestations` keyed by `(issuer_id, decision_id)` with `review_decision_id`. Partial unique indexes allow one active `RECORD_PASS` and one active `RECORD_PROVISIONAL_FAIL` per commitment. |
| Worker | `apps/web/scripts/worker.ts`, `apps/web/lib/server/review-routing.ts` | Runs quiz auto-pass (`processCommitmentReview`), finalization, timeouts, settlement, and bonus pool steps. It never looks at B2B rows. |
| Manual path | `apps/web/scripts/ops-cli.ts` (`pass`, `provisional-fail`) | Reference for how a verifier decision is claimed in the DB, sent with `recordPass` / `recordPassV2` / provisional fail, and marked `CONFIRMED` or `FAILED`. |
| Demo | `npm run demo:b2b` | Runs everything in memory with a fake executor that confirms immediately. Keep it passing. |

## Known problems to fix

1. **Nobody executes B2B decisions.** Accepted rows stay `PENDING` forever.
2. **Auto-pass can overwrite a B2B pass.** `PostgresAutoPassStore.upsertAutoPassDecisionPending` takes over a `RECORD_PASS` row once it is older than 60 seconds and rewrites `submission_id`, `reason`, and `reviewer_wallet`. That would erase the `[b2b:...]` reason and the link to the partner's result.
3. **A B2B provisional fail blocks review forever.** In `classifyCommitmentReviewRoute`, any `PENDING` non-pass decision blocks the commitment, so it never reaches the mentor queue and ends as a review timeout (full refund).
4. **Scope is one cohort.** The old `resolveApprovedCourseIdForCohort` only accepted `LOCKIN_COHORT_ADDRESS`. Use the approved mapping list instead (`buildApprovedCohortMappings` in `apps/web/lib/server/pass-proof.ts`, fed by `LOCKIN_VERIFIED_COHORT_COURSES_JSON`).
5. **API key check** was optional and used a plain string comparison. Make it required when the route is enabled, and compare in constant time.

## Program rules the executor must respect

- `record_pass` / `record_pass_v2(submission_received_at)`: commitment `ACTIVE`, `now < review_due_at`, and `locked_at <= submission_received_at < cutoff_at` with `submission_received_at <= now`. Use the attestation's `evaluatedAt` (Unix seconds) as `submission_received_at`. The verifier already checks `lockedAt <= evaluatedAt <= chainNow` and `evaluatedAt < cutoffAt` for a pass.
- `record_provisional_fail` / `_v2`: commitment `ACTIVE` and `cutoff_at <= now < review_due_at`. A fail that arrives **before** cutoff must wait in `PENDING` and be sent once cutoff passes. If `review_due_at` is reached first, mark it `FAILED` with a clear error. The commitment then times out to a full refund.
- The appeal window starts at the fail transaction's time. The learner must be able to read the reason before that, so keep writing the reason to `review_decisions` first (already the case).
- The signer must be the policy's `verifier`. Refuse to run if `LOCKIN_VERIFIER_KEYPAIR` does not match, as the worker already does for auto-pass.
- V2 policies need the `bonus_pool` PDA account on `record_pass_v2`. This applies to fixed-date, self-paced, hybrid, and the open course from PR #47.

## Scope of work

1. **Worker executor for B2B rows.**
   - Each cycle, find `review_decisions` rows joined to `b2b_attestations` with `tx_status = 'PENDING'` for the configured cohort, or for all approved cohorts if you widen the worker.
   - Claim each row with a lease (advisory lock or `updated_at` claim token, like the auto-pass store), re-read the commitment on-chain, and send the matching instruction.
   - Mark `CONFIRMED` with the signature, or `FAILED` with the error.
   - Record attempts and backoff in `settlement_jobs`. Adding a job type such as `B2B_DECISION` needs a migration that extends the check constraint.
   - Crash recovery: if the chain already shows the decision (`FINAL/PASS`, or `PROVISIONAL_FAIL` for a fail), reconcile the row to `CONFIRMED` without sending again.
2. **Keep B2B and auto-pass apart.**
   - Auto-pass must never take over or rewrite a row that has a `b2b_attestations` link.
   - The review classifier should treat a commitment with a pending B2B decision as "waiting for B2B execution", not as a mentor-queue or blocked case.
3. **Re-enable the route.**
   - Restore a live dependency builder: Postgres store, chain client, issuer registry from `LOCKIN_B2B_ISSUER_REGISTRY_JSON`, and an executor that returns `PENDING` (no keys in the web runtime). Set `verifierWallet` to the policy verifier's public key.
   - Require `x-lockin-internal-key` to match `LOCKIN_B2B_INTERNAL_API_KEY`, compared in constant time. With no key configured, keep returning 503.
   - Widen issuer and course scope to the approved cohort mappings.
4. **Let a partner see when a result is executed.** Add an additive read endpoint, for example `GET /v1/internal/b2b/attestations/{issuerId}/{decisionId}`, behind the same key. It returns `txStatus` (`PENDING`, `CONFIRMED`, or `FAILED`), `txSignature`, and the error code on failure. Update the OpenAPI contract, `contracts/fixtures/http.json`, and the generated types (`npm run contract:types`). The console will read the same fields, so agree on the shape with Arya before merging.
5. **Docs and config.**
   - Update B4-03 (section 3) and the Phase B backlog.
   - Add any new env vars to `.env.example`.
   - Write a short Devnet evidence doc in the style of `lock-in-hybrid-devnet.md`.

## Acceptance checks

- A valid signed PASS for an active Devnet commitment returns 201 with `txStatus: "PENDING"`. After one worker cycle, the commitment is `FINAL/PASS` on-chain, the row is `CONFIRMED`, and the status endpoint returns the signature.
- A signed PROVISIONAL_FAIL sent before cutoff stays `PENDING`, is executed after cutoff, and opens the appeal window. Sent after the review deadline, it ends `FAILED`, and the learner gets the timeout refund.
- Identical replay returns 200 with the same `reviewDecisionId`. A conflicting replay returns 409. Neither creates a second decision or transaction.
- With the worker stopped, results stay `PENDING` and execute on the next run. Killing the worker after sending but before marking reconciles to `CONFIRMED` without a second transaction.
- Auto-pass never changes a B2B row. A commitment with a B2B decision never also gets an auto-pass decision.
- A wrong or missing internal key returns 401. A revoked issuer returns 403. A cohort outside the approved mappings returns 422.
- `npm run check`, `npm run test:web`, and `npm run demo:b2b` pass. Add tests for the executor, crash recovery, takeover protection, the pre-cutoff fail wait, the key check, and the status endpoint.
- Program changes are not expected. If one turns out to be needed, stop and agree on it with Rakha first, since it changes the shared IDL and the Devnet program.

## Out of scope

- The partner console UI (Arya, next).
- A DB-backed issuer registry with key rotation, per-issuer rate limits, mTLS, signed webhooks, a public npm SDK, and zkTLS. B4-03 lists these for Phase C. Note anything you find in the PR.
- Real funds or mainnet.

## Working rules

- Do not put any AI tool name, co-author trailer, or "generated with" line in commits, PR descriptions, reviews, or comments.
- PR #47 (open self-paced Learn) also edits `apps/web/scripts/worker.ts`, `solana.ts`, and `commitment-service.ts`. Start after it merges, or rebase onto it before review.
- Open a PR for review before merging. Do not self-merge. Record the Devnet signatures you produce in the evidence doc. Keep keypairs, database URLs, and API keys out of the repository.

## What Arya needs back

- The PR link, the final status endpoint shape, and the evidence doc.
- Which table and columns hold each partner's results (issuer, commitment, outcome, `tx_status`, `tx_signature`, timestamps), so the console can list them per issuer.
- Any open decision about how partners authenticate. The console needs this to enforce ownership on the server.

## Finalized implementation decisions

### 1. Status endpoint (`GET /v1/internal/b2b/attestations/{issuerId}/{decisionId}`)

Protected by the same required constant-time `x-lockin-internal-key` header (`503` when `LOCKIN_B2B_INTERNAL_API_KEY` is unset, `401` when missing or mismatched, `404 ATTESTATION_NOT_FOUND` when unknown).

Response schema (`B2bAttestationStatusResponse`, all timestamps UTC RFC 3339 seconds with `Z`):

```json
{
  "issuerId": "partner-solana-guild-devnet",
  "decisionId": "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01",
  "reviewDecisionId": "b8c4e5f1-2345-4678-9abc-def012345678",
  "commitmentAddress": "7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D",
  "cohortAddress": "ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1",
  "cohortId": "d36650cf-1497-4f5a-8b15-2fc7d28db6e4",
  "courseId": "9e3e183e-c378-47c5-a189-24a546c2ebd1",
  "learnerWallet": "AG9ZypHFV3vz2dJXomiDvyNDFkCyXHp83yFodCqFJDWM",
  "policyVersion": "v2",
  "outcome": "PASS",
  "action": "RECORD_PASS",
  "reason": "Verified milestone completion in simulated partner LMS.",
  "txStatus": "CONFIRMED",
  "txSignature": "5MDYvuEstzyFwk4ZT62SQ2yxXpe91DLPaK81opFmcTpS8jL3zbAHj6zXXrtGirXYkgufiHoBRGPYfLpCp6Kq2viZ",
  "errorCode": null,
  "errorMessage": null,
  "canonicalHash": "98a5dab93bce8395d634870fc16b68719bb5b96c24e2f37d2e62c1351745c984",
  "evaluatedAt": "2027-01-14T12:00:00Z",
  "recordedAt": "2027-01-14T12:10:00Z",
  "confirmedAt": "2027-01-14T12:10:15Z",
  "updatedAt": "2027-01-14T12:10:15Z"
}
```

- `reason` is read from `b2b_attestations.reason` without the `[b2b:<issuerId>]` prefix stored in `review_decisions.reason`.
- `confirmedAt` is set only when `txStatus === "CONFIRMED"` (`null` otherwise), independent of `updatedAt` (which also advances on retries).
- `errorCode` is populated only when `txStatus === "FAILED"` and restricted to the fixed enum:
  `COMMITMENT_NOT_ACTIVE`, `REVIEW_WINDOW_EXPIRED`, `VERIFIER_MISMATCH`, `CHAIN_REJECTED`, `RETRY_EXHAUSTED`.
- `errorMessage` is a single partner-safe sentence (no stack traces or raw RPC logs) when `FAILED`, and `null` otherwise.
- Refund and bonus fields are intentionally omitted; `/console` reads them from the shared commitment projection.

### 2. Tables and columns for `/console`

Join `public.b2b_attestations` (`a`) with `public.review_decisions` (`rd`) on `rd.id = a.review_decision_id`:

- Filter & sort per issuer using index `idx_b2b_attestations_issuer_created` on `b2b_attestations (issuer_id, created_at DESC)` (added in `008_b2b_onchain_execution.sql`).
- Partner metadata on `b2b_attestations`: `issuer_id`, `decision_id`, `review_decision_id`, `commitment_address`, `cohort_address`, `cohort_id`, `course_id`, `learner_wallet`, `policy_version`, `outcome`, `reason`, `payload_hash`, `evaluated_at`, `created_at` (`recordedAt`), `confirmed_at`, `error_code`, `error_message`.
- Execution state on `review_decisions`: `action`, `tx_status`, `tx_signature`, `updated_at`.
- Retry/backoff tracking on `settlement_jobs`: `commitment_address`, `job_type = 'B2B_DECISION'`, `status`, `attempts`, `tx_signature`, `last_error`, `updated_at`.

### 3. Open partner authentication decision for `/console`

Internal intake and status routes currently share one server-to-server `LOCKIN_B2B_INTERNAL_API_KEY` header while Ed25519 signatures authenticate each `issuerId` on `POST`. Before exposing a partner-facing `/console` list endpoint, decide whether partner sign-in uses:
1. Ed25519 wallet/key challenge sessions bound to an `issuerId` (matching Learn's wallet challenge flow), or
2. Per-issuer scoped API tokens / operator-provisioned sessions stored in a Phase C `b2b_issuers` table so the server enforces `issuer_id` ownership on every list/detail query.
