# B2B signed-attestation on-chain execution on Devnet

Lock-In accepts signed Ed25519 completion attestations at `POST /v1/internal/b2b/attestations`, persists them as `PENDING` without holding verifier keys in the web runtime, and executes them on Solana Devnet inside `apps/web/scripts/worker.ts` using `LOCKIN_VERIFIER_KEYPAIR`. Partners and the upcoming `/console` poll execution status at `GET /v1/internal/b2b/attestations/{issuerId}/{decisionId}`.

## Runbook on Devnet

1. Apply database migrations (`007_b2b_attestations.sql` and `008_b2b_onchain_execution.sql`):

```sh
npm run db:migrate
```

2. Configure the web runtime with:
   - `LOCKIN_MODE=live`, `LOCKIN_DATABASE_URL`, `LOCKIN_SOLANA_RPC_URL`, `LOCKIN_PROGRAM_ID`
   - `LOCKIN_VERIFIED_COHORT_COURSES_JSON` (all approved cohorts/courses)
   - `LOCKIN_B2B_INTERNAL_API_KEY` (required; leaving it empty keeps `/v1/internal/b2b/*` returning `503`)
   - `LOCKIN_B2B_ISSUER_REGISTRY_JSON` (registered partner Ed25519 public key and allowed scope)
   - Never set `LOCKIN_VERIFIER_KEYPAIR` in the web runtime.

3. Submit a signed attestation via `createLockInB2bClient` (`apps/web/lib/b2b/sdk.ts`) with `X-LockIn-Internal-Key: <LOCKIN_B2B_INTERNAL_API_KEY>`:
   - Expect `201 Created` with `txStatus: "PENDING"` and `reviewDecisionId`.
   - Replaying the exact same payload returns `200 OK` (`replayed: true`, same `reviewDecisionId`).
   - Replaying the same `decisionId` with different fields returns `409 ATTESTATION_CONFLICT`.

4. Run one worker cycle on the operator host holding `LOCKIN_VERIFIER_KEYPAIR`:

```sh
npm run worker -- --once
```

   - For `PASS`: the worker sends `record_pass_v2(evaluatedAt)` (with `bonus_pool` PDA on v2 policies) or `record_pass(evaluatedAt)`, marks `review_decisions.tx_status = 'CONFIRMED'`, sets `b2b_attestations.confirmed_at`, and records `settlement_jobs` (`job_type = 'B2B_DECISION'`).
   - For `PROVISIONAL_FAIL` before cutoff: the worker leaves the row `PENDING` until `chainNow >= cutoffAt`, then sends `record_provisional_fail_v2` / `record_provisional_fail`. If `reviewDueAt` passes first, the worker marks it `FAILED` with `errorCode: "REVIEW_WINDOW_EXPIRED"`.

5. Poll `GET /v1/internal/b2b/attestations/{issuerId}/{decisionId}` with `X-LockIn-Internal-Key`:
   - Confirm `txStatus: "CONFIRMED"`, non-null `txSignature` and `confirmedAt`, raw partner `reason` (no `[b2b:...]` prefix), and `errorCode: null`.

## Verification status (December 10, 2026)

- **Automated verification:** `npm run check` (70 HTTP fixtures, 4 settlement cases, 8 Ed25519 B2B cases, Redocly OpenAPI lint, Biome 123 files, TypeScript across `@lock-in/web` and `@lock-in/protocol`), `npm run build`, `npm run test:web` (88/88 pass), and `npm run demo:b2b` (7/7 scenarios) all passed.
- **Live Devnet signature capture:** Pending execution on the operator host that holds `LOCKIN_VERIFIER_KEYPAIR` and Test USDC mint authority (neither keypair is stored on this development machine). Record the resulting Devnet policy address, commitment address, `PASS` signature, and `PROVISIONAL_FAIL` signature in the table below once run on the verifier host.

| Scenario | Policy | Commitment | Decision tx | Status endpoint |
| --- | --- | --- | --- | --- |
| Signed PASS -> worker -> FINAL/PASS | Pending verifier host run | Pending | Pending | Pending |
| Pre-cutoff PROVISIONAL_FAIL -> post-cutoff worker | Pending verifier host run | Pending | Pending | Pending |
