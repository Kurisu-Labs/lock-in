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

## Run a live Console rehearsal

Set the sensitive `LOCKIN_DEVNET_DEMO_PASS_JSON` environment variable in the Learn server for a time-limited rehearsal. Include `issuerId`, the exact partner account `email`, the configured Learn `policy` address, up to ten `wallets` (public keys), `expiresAt` as an ISO 8601 UTC time, and the dedicated partner `signingSeedHex` (32 bytes encoded as hex). The registered partner signing public key must match the seed. Remove or expire the configuration after the rehearsal.

Only that Console account sees **Send a Devnet demo result**. Lock Test USDC from an approved wallet before clicking **Send PASS**. The server signs and records a queued attestation using the normal partner verifier. **Results** shows the transaction once the worker confirms it.

Keep the Solana verifier and relayer credentials on the worker host. With the chosen Devnet policy and grading configuration, run the worker for the rehearsal window with `npm run worker -- --interval-seconds 15`. The worker covers both the on-chain decision and the settlement. Start it before opening the demo and stop it after the rehearsal.

## Verification status (December 10, 2026)

- `npm run check`, 90 web tests, the repo-local B2B demo, and a live-mode Next.js build passed on `d617540`.
- The live smoke used a loopback web app and PostgreSQL database with migrations 007 and 008 applied. The verifier key stayed on the worker host. The issuer and learner wallets were controlled test accounts using Test USDC on Devnet.
- The API returned 201 with `PENDING` on both new attestations. An identical replay returned 200 and the same review decision ID for each.

Both cases used the [isolated open self-paced policy](https://explorer.solana.com/address/HcEt5wNm8U1zB7ZPwGqjKotDpTWKhh7sK9Zw66Emmf9a?cluster=devnet), created in the [setup transaction](https://explorer.solana.com/tx/2Mv4A9Ffh317np9msgr5TP9woLwm4kcmHG4v4FwExm6ePLXQMVBYmHo6w2xXMfpr5nmLD1z7izbrZnL4MMLh91Qq?cluster=devnet).

| Scenario | Commitment | Finalized decision transaction | Status API |
| --- | --- | --- | --- |
| PASS | [Learner A commitment](https://explorer.solana.com/address/FUuTZkrCAjqrYgUBWJPBnuRXpmmnRrdhwi5gvFJtDtWi?cluster=devnet) | [record_pass_v2](https://explorer.solana.com/tx/43obgSbP3vTTHLNd5mgYxeAmriB1GAJUwbisy3yyhVpkyZBPR4PHCb1NVDVimNDBwmvZigYJT9UNP2DBKJRw8HmN?cluster=devnet) (slot 531494518) | `CONFIRMED`, with signature and confirmation time |
| Provisional fail after cutoff | [Learner B commitment](https://explorer.solana.com/address/CaEWsSwQwMd8c9B9VBiKxWz2tArxjpBJPd6WJZNWs5aF?cluster=devnet) | [record_provisional_fail_v2](https://explorer.solana.com/tx/3it9p4ae4MczSHESX4W8UjXCKntMVcQdba2eDreWntUQj6cJWBBkCu7HqKAwJos38i6qDuLgTwHBprUEi1gSjekV?cluster=devnet) (slot 531494825) | `PENDING` before cutoff, then `CONFIRMED` with signature and confirmation time |

The first worker cycle recorded PASS and left the second attestation pending. The controlled learner then [withdrew](https://explorer.solana.com/tx/5WkLaaX7uCWgSrZV2yh66uJGNXQdazuJJH9HxFiadjPXf7UjfyYaE327VBXsiKkMEBHsgqa8oH1J3pp2fEkL1vw3?cluster=devnet), advancing the cutoff to 2026-12-10T09:16:27Z. A later worker cycle recorded the provisional failure and started its normal appeal window. The first commitment settled as PASS.

Before partner use, make recovery verify the transaction that applied the attestation. The worker can currently reconcile an uncertain send from commitment state alone. When another reviewer records a matching outcome in that interval, the status can show `CONFIRMED` without a signature for the partner's attestation.
