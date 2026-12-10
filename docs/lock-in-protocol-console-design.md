# Lock-In Protocol console: design

- **Status:** First release implemented in PR #50. Rakha confirmed the four decisions below.
- **Owner:** Arya.
- **Depends on:** PR #49 (B2B on-chain execution) merged with its review fixes and Devnet evidence.

## Goal

A partner signs in to `/console` on the Protocol site and sees every learner result it sent to Lock-In. For each result it can see whether the result was executed on-chain, how the commitment ended, and where the learner's money went. The console is read-only in its first release.

## Users and scope

| In the first release | Later |
| --- | --- |
| One signed-in partner, scoped to one `issuerId` | Several team members per partner, with roles |
| List and detail of the partner's attestations | Sending results from the console |
| Execution status, on-chain commitment state, refund, deduction, and fixed bonus | Webhooks, CSV export, analytics |
| Sign-in with a registered console key | Key rotation UI and issuer revocation UI |

The console never shows quiz answers, project links, reviewer notes, or another issuer's records.

## Sign-in

**Proposal:** challenge-signature with a separate console key per issuer.

1. The issuer registry entry gains `consoleKeys`: one or more Ed25519 public keys allowed to view the console. They are separate from the key that signs attestations, so a stolen console key cannot submit results. The attestation key is never accepted for sign-in, even if a registry entry lists it under `consoleKeys`.
2. `POST /v1/partner/auth/challenge` with `{ issuerId, publicKey }` returns a one-time message that binds the domain `lock-in.partner.console.v1`, the issuer, the key, the Protocol origin, a random challenge ID, and an expiry five minutes out. It is rate limited per IP and per issuer.
3. The partner signs the message. A console key is a normal Solana Ed25519 keypair, so it can live in Phantom and sign with `signMessage`, the same way Learn signs in learners. A small SDK helper covers partners who keep keys outside a wallet.
4. `POST /v1/partner/auth/session` verifies the signature against a registered console key of an `ACTIVE` issuer, consumes the challenge, and sets `lockin_partner_session` (`HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS, 8-hour TTL). Sessions are stored hashed in a new `partner_sessions` table, following `apps/web/lib/server/auth.ts`.
5. `DELETE /v1/partner/auth/session` signs out. Revoking an issuer ends its sessions on the next request.

The shared `LOCKIN_B2B_INTERNAL_API_KEY` is not used by the console. It cannot tell partners apart.

## Where the API lives

**Proposal:** the partner endpoints live in Learn's backend (`apps/web`, under `/v1/partner/*`), which already has the database, sessions, rate limiting, and the chain client. The Protocol app stays free of database credentials.

`apps/protocol` adds a Next.js rewrite from `/v1/partner/:path*` to the Learn origin, configured with `LOCKIN_API_ORIGIN`. The browser sees one origin, so the session cookie works without cross-site cookies or CORS. Every partner endpoint checks `Origin` against the Protocol origin, as Learn's mutating routes do.

## API

All responses use `Cache-Control: no-store`. Every query filters by the session's issuer on the server: `WHERE a.issuer_id = $sessionIssuerId`. A record that belongs to another issuer returns 404, not 403, so IDs cannot be probed.

| Method and path | Purpose | Main responses |
| --- | --- | --- |
| `POST /v1/partner/auth/challenge` | Start sign-in | 201, 400, 403 unknown or revoked issuer, 429 |
| `POST /v1/partner/auth/session` | Finish sign-in | 200 with `{ issuerId }`, 401 bad or expired challenge |
| `DELETE /v1/partner/auth/session` | Sign out | 204 |
| `GET /v1/partner/me` | Header and scope | 200 `{ issuerId, status, cohorts[] }`, 401 |
| `GET /v1/partner/attestations` | List | 200 `{ items[], nextCursor }`, 401, 503 |
| `GET /v1/partner/attestations/{decisionId}` | Detail | 200, 401, 404, 503 |

**List.** Query parameters: `status` (`PENDING`, `CONFIRMED`, `FAILED`), `cohortAddress`, `limit` (default 50, max 100), and `cursor`. Pagination uses the keyset `(created_at DESC, decision_id DESC)`, backed by `idx_b2b_attestations_issuer_created_decision` from migration 009. Each response also has `counts` per status for the filter tabs. Each item has `decisionId`, `learnerWallet`, `courseId`, `cohortAddress`, `outcome`, `txStatus`, `errorCode`, `recordedAt`, and `updatedAt`. The list reads only the database. It does not call the chain once per row.

**Detail.** It returns `{ attestation, commitment }`. `attestation` is the PR #49 status response. `commitment` is read from chain through the existing `ChainClient`, and is null when no account exists at the recorded address:

```json
{
  "address": "...",
  "state": "SETTLED",
  "outcome": "PASS",
  "principal": "20000000",
  "funds": { "refund": "20000000", "slash": "0" },
  "fixedReward": { "amount": "2000000", "status": "PAID" },
  "cutoffAt": "2027-01-15T00:00:00Z",
  "reviewDueAt": "2027-01-18T00:00:00Z",
  "finalizedAt": "2027-01-14T12:10:15Z",
  "settledAt": "2027-01-14T12:11:02Z",
  "explorer": { "commitment": "https://explorer.solana.com/address/...?cluster=devnet", "decisionTx": "https://explorer.solana.com/tx/...?cluster=devnet" }
}
```

If the chain read fails, the detail returns 503. It never fills in a guessed state.

The first release shows principal, refund, deduction, and the open-course fixed bonus. `fixedReward` is null unless the commitment has a reward receipt, and uses Learn's projection in `commitment-service.ts`: `RESERVED` until settlement, `PAID` for a settled PASS, and `RELEASED` for a settled FAIL or CANCELLED, whose reservation returns to the pool. A settled receipt on a commitment that is not settled returns 503. Hybrid payment fields are left for a later release.

## Screens

Every console route uses the Protocol shell and DESIGN.md tokens, with one primary action per screen.

1. **`/console/sign-in`.** Issuer ID field, then **Sign in with a console key**. Errors show in plain text for an unknown issuer, a revoked issuer, a wrong key, an expired challenge, and rate limiting.
2. **`/console`.** The header shows the issuer ID, the network, and **Sign out**. The main view is a results table with these columns: learner wallet (shortened, with copy), course, outcome, execution status (badge with icon and text), recorded time, and last update. Status filter tabs show counts. On a phone, rows stack into label/value pairs.
3. **`/console/results/[decisionId]`.** The top is a four-step line: received, executed on-chain, final result, settled. The current step is marked. Below it: the partner's reason, the error code and message when the result failed, the money breakdown (refund, deduction, and the bonus when a receipt exists, shown as "No bonus" when it was released), and Explorer links. **Back to results** returns to the list with its filters kept.

**States.** Each data view has these states:

| State | What it says or does |
| --- | --- |
| Loading | Says what it is loading. |
| Empty | "No results sent yet", with a link to the integration guide. |
| Filtered to nothing | Explains why, and offers to clear the filter. |
| Expired session (401) | Sends the partner back to sign-in, then returns them to the same page. |
| Chain or database outage (503) | Says that nothing changed, and offers **Try again**. |

## Data sources

| Shown | Source |
| --- | --- |
| Result, reason, decision IDs, timestamps | `b2b_attestations` |
| Execution status and signature | `review_decisions.tx_status`, `tx_signature` |
| Failure code and message | `b2b_attestations.error_code`, `error_message` |
| Commitment state, refund, deduction, settled time | Solana commitment account (detail only) |
| Fixed bonus | Reward receipt account (detail only). Hybrid payment comes later. |

## Security and privacy

- Issuer scope is enforced on the server in every query. The browser never sends an issuer ID after sign-in.
- Challenges are single-use and bound to the origin. Sessions are hashed at rest and revoked with the issuer.
- Every sign-in is logged with issuer, key, time, and IP hash, for audit.
- The console shows only what the partner already sent (learner wallet, course, outcome, reason) plus public chain data.

## Implementation order

1. Add `consoleKeys` to `LOCKIN_B2B_ISSUER_REGISTRY_JSON` and its parser. Add migration `009_partner_sessions.sql` (sessions, challenges, sign-in audit).
2. Build the partner auth endpoints, `GET /v1/partner/me`, the list, and the detail in `apps/web`, with an OpenAPI change, fixtures, and generated types.
3. Add the rewrite and `LOCKIN_API_ORIGIN` to `apps/protocol`, then build the three screens.
4. Test issuer isolation (issuer A cannot read B's list or detail), expired and revoked sessions, pagination, chain outage, and mobile layout. Then run one Devnet walkthrough on a confirmed PR #49 result.

## Acceptance checks

- A partner with a registered console key signs in and sees only its own results. Another issuer's `decisionId` returns 404.
- A pending result becomes confirmed in the console after a worker cycle, without a reload trick or a stale cache.
- The detail of a settled PASS shows the refund, the bonus when present, and working Explorer links. A failed execution shows its error code and message.
- Revoking the issuer ends the session on the next request.
- `apps/web` and `apps/protocol` build and pass checks independently.

## Decisions (confirmed by Rakha)

1. **A separate console key per issuer**, rather than signing in with the attestation key, for least privilege.
2. **API in `apps/web` under `/v1/partner/*`, reached through a rewrite from `apps/protocol`**, rather than giving the Protocol app its own database access.
3. **Keep the issuer registry in env JSON for now** and add `consoleKeys` there, with the move to Postgres left for Phase C as B4-03 notes.
4. **First-release fields:** principal, refund, deduction, and the fixed bonus status. Hybrid payment fields follow later.
