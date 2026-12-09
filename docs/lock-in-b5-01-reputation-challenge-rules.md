# Lock-In Phase B — B5-01 Reputation Challenge Rules and Contract

- **Status:** Implemented for Sprint 5 end-to-end delivery.
- **Owner:** Arya (end-to-end Sprint 5 per [Phase B workflow proposal](lock-in-phase-b-sprints-2-6-workflow-proposal.md)).
- **Source of truth:** Existing on-chain verified PASS records (`apps/web/lib/server/pass-proof.ts` + approved cohort mappings). Completion credentials (Sprint 3 SBT) are optional and not required to qualify.

## 1. Concrete Utility (One Function, No Public Score)

Verified completion history unlocks access to one internal advanced Devnet challenge:

- **Challenge ID:** `solana-escrow-audit-challenge`
- **Title:** `Solana Escrow Audit Challenge`
- **Public summary:** Visible on `/challenges` and `/challenges/solana-escrow-audit-challenge` (title, scope overview, eligibility rules).
- **Restricted challenge brief & audit tasks:** Stored server-side only and delivered exclusively by `GET /v1/challenges/{slug}` after server-side eligibility verification.

No public reputation score, numeric leaderboard, or failure history is published.

## 2. Eligibility and Deduplication Rules

| Rule | Definition |
| --- | --- |
| **Eligibility threshold** | `requiredDistinctCourses = 2` confirmed `PASS` outcomes (`FINAL/PASS` or `SETTLED/PASS`) from **two distinct `courseId` values** for the **signed-in session wallet**. |
| **Deduplication unit** | `courseId` (case-insensitive UUID). Passing multiple approved cohorts of the **same** `courseId` counts exactly **once** (`qualifiedCount = 1`, `duplicateCompletionsExcluded >= 1`). |
| **Deterministic canonical selection** | When a wallet has multiple confirmed PASS commitments for the same `courseId`, the earliest `finalizedAt` timestamp (tie-broken lexicographically by `commitmentAddress`) is reported in `countedCourses[]`. |
| **Approved policy allowlist** | Only cohort policies registered in `buildApprovedCohortMappings(config)` (`LOCKIN_COHORT_ADDRESS` + optional `LOCKIN_VERIFIED_COHORT_COURSES_JSON`) are evaluated. Unmapped policies are never counted. |
| **Wallet binding & anti-spoofing** | For every approved policy, the server derives the canonical Commitment PDA from `["commitment", policyAddress, sessionWallet]` under `LOCKIN_PROGRAM_ID`, checks account owner, policy PDA, `commitment.learner === sessionWallet`, `commitment.policyAddress === policyAddress`, and `(state === "FINAL" || state === "SETTLED") && outcome === "PASS"`. Proofs from another wallet can never be counted. |
| **RPC / config outage behavior** | If Devnet RPC fails or no approved policy mappings are configured, both endpoints return `503 TEMPORARILY_UNAVAILABLE` (never silently downgrading an eligible wallet to `LOCKED`). |

## 3. Learner Visibility and Privacy

### Shown to the Authenticated Learner (Private `Cache-Control: no-store`)
- `qualifiedCount` vs `requiredDistinctCourses` (`2`) and `remainingRequired`
- `countedCourses[]`: `courseId`, `courseTitle`, `policyAddress`, `commitmentAddress`, `finalizedAt` (UTC)
- `duplicateCompletionsExcluded`: integer count of extra same-course PASSes deduplicated
- Clear status explanation (`eligible: true` -> action to enter challenge; `eligible: false` -> what is still required)

### Never Shown
- Raw quiz scores, quiz answers, project/artifact URLs, failed or withdrawn commitments, or other learners' addresses.

## 4. Additive HTTP Contract

Both endpoints require the active Phantom wallet session cookie (`lockin_session`) and return `Cache-Control: no-store` on all responses:

1. **`GET /v1/reputation/challenge`** (`operationId: getChallengeEligibility`)
   - `200 OK`: `ChallengeEligibilityResponse`
   - `401 UNAUTHENTICATED`: missing or expired wallet session
   - `503 TEMPORARILY_UNAVAILABLE`: RPC or policy config unavailable
2. **`GET /v1/challenges/{slug}`** (`operationId: getChallengeContent`)
   - Enforces the exact same server-side eligibility check on direct requests.
   - `200 OK`: `ChallengeContentResponse` (restricted audit tasks; server-only live content)
   - `401 UNAUTHENTICATED`: missing or expired wallet session (checked before RPC)
   - `404 CHALLENGE_NOT_FOUND`: unknown challenge slug (checked after session, before RPC)
   - `403 CHALLENGE_LOCKED`: authenticated wallet has fewer than 2 distinct verified course PASSes
   - `503 TEMPORARILY_UNAVAILABLE`: RPC or policy config unavailable

## 5. Testable Acceptance Criteria (B5-02 & B5-03)

- Two verified PASSes across two distinct `courseId`s -> `eligible: true`, `qualifiedCount: 2`, `GET /v1/challenges/solana-escrow-audit-challenge` returns `200`.
- One verified PASS -> `eligible: false`, `qualifiedCount: 1`, `remainingRequired: 1`, direct challenge route returns `403 CHALLENGE_LOCKED`.
- Two verified PASSes for the **same** `courseId` across two different approved cohorts -> deduplicated to `qualifiedCount: 1`, `duplicateCompletionsExcluded: 1`, `eligible: false`, direct route returns `403 CHALLENGE_LOCKED`.
- PASS commitment belonging to another wallet -> ignored (`qualifiedCount: 0`, `403`).
- Expired/missing session -> `401`; unknown challenge slug -> `404` before RPC; RPC outage -> `503`.
- Direct URL access to `/challenges/solana-escrow-audit-challenge` enforces the exact same server rule, and live browser bundles exclude server challenge tasks.
