# B4-03 — Internal B2B Integrator Guide and Phase C Readiness Notes

The deployed app returns `503 TEMPORARILY_UNAVAILABLE` for B2B attestation intake until the verifier worker can execute those decisions. The in-memory SDK demo remains available for internal checks.

**Status:** Prototype complete (Phase B Sprint 4)
**Owner:** Arya
**Related:** [B4-01 Attestation Contract](lock-in-b4-01-b2b-attestation-contract.md), [Final Plan §11 (B2B Integration)](lock-in-final-plan-v1.1.md#11-integrasi-b2b), [Phase B Workflow Proposal](lock-in-phase-b-sprints-2-6-workflow-proposal.md)

## 1. Using the Thin TypeScript SDK Client

The internal prototype SDK lives at [`apps/web/lib/b2b/sdk.ts`](../apps/web/lib/b2b/sdk.ts) and depends only on Node's built-in `node:crypto` and `fetch`.

```ts
import { createLockInB2bClient } from "../lib/b2b/sdk";

const client = createLockInB2bClient({
  baseUrl: "http://127.0.0.1:3000",
  issuerId: "partner-solana-guild-devnet",
  privateKey: issuerEd25519PrivateKey, // KeyObject, 32-byte seed, or PKCS8 PEM
  internalApiKey: process.env.LOCKIN_B2B_INTERNAL_API_KEY, // optional transport guard
});

const { signed, result } = await client.submitResult({
  cluster: "devnet",
  decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01", // stable UUID per evaluation
  commitmentAddress: "7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D",
  learnerWallet: "AG9ZypHFV3vz2dJXomiDvyNDFkCyXHp83yFodCqFJDWM",
  cohortAddress: "ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1",
  cohortId: "d36650cf-1497-4f5a-8b15-2fc7d28db6e4",
  courseId: "9e3e183e-c378-47c5-a189-24a546c2ebd1",
  policyVersion: "v2",
  rubricVersion: "solana-foundations-v1",
  outcome: "PASS",
  reason: "Verified milestone completion in simulated partner LMS.",
  evaluatedAt: "2027-01-14T12:00:00Z",
});
```

### Local Self-Verification

Before sending, integrators can check canonical serialization and Ed25519 signature validity locally:

```ts
const valid = client.verifyLocally(signed);
```

### Polling Execution Status

Once `POST /v1/internal/b2b/attestations` returns `201 Created` (`txStatus: "PENDING"`), poll the status endpoint behind the same `x-lockin-internal-key` header:

```http
GET /v1/internal/b2b/attestations/{issuerId}/{decisionId}
X-LockIn-Internal-Key: <LOCKIN_B2B_INTERNAL_API_KEY>
```

The response includes `txStatus` (`PENDING`, `CONFIRMED`, or `FAILED`), `txSignature`, `confirmedAt` (UTC RFC 3339 seconds when confirmed, `null` otherwise), `updatedAt`, raw partner `reason` (without any `[b2b:...]` prefix), and partner-safe `errorCode` (`COMMITMENT_NOT_ACTIVE`, `REVIEW_WINDOW_EXPIRED`, `VERIFIER_MISMATCH`, `CHAIN_REJECTED`, `RETRY_EXHAUSTED`) + `errorMessage` when `FAILED`.

### Response Statuses and Safe Retry Rules

| HTTP Status | `status` / `code` | Meaning | Retry Behavior |
| --- | --- | --- | --- |
| `201 Created` | `ACCEPTED` | Attestation verified and recorded once in `review_decisions`. | Do not retry. Persist `reviewDecisionId`. |
| `200 OK` | `REPLAYED` | Identical `(issuerId, decisionId, canonicalHash)` already `PENDING` or `CONFIRMED`. | Safe terminal success. Same `reviewDecisionId` returned. |
| `400` | `BAD_REQUEST` | Schema violation, invalid UUID/pubkey/timestamp, or CR/LF injection. | Fix payload; do not auto-retry. |
| `401` | `INVALID_ATTESTATION_SIGNATURE` | Ed25519 signature does not verify against registered issuer key. | Fix key/canonical serialization; do not retry. |
| `403` | `ISSUER_NOT_REGISTERED` / `ISSUER_REVOKED` | Issuer unknown or revoked in Lock-In registry. | Escalate to Lock-In ops; do not retry. |
| `409` | `ATTESTATION_EXECUTION_FAILED` | Identical `(issuerId, decisionId)` previously reached terminal `FAILED` in the worker. | Do not retry with this `decisionId`; inspect `GET .../attestations/{issuerId}/{decisionId}` for `errorCode` and `errorMessage`. |
| `409` | `ATTESTATION_CONFLICT` | Same `decisionId` submitted with different payload fields. | Never reuse a `decisionId` across different outcomes. |
| `409` | `COMMITMENT_NOT_ACTIVE` / `COMMITMENT_ALREADY_DECIDED` | Commitment is already decided or no longer `ACTIVE` on-chain. | Reconcile state from chain; do not retry. |
| `422` | `ATTESTATION_EXPIRED` / `POLICY_MISMATCH` | Expired TTL, wrong cluster/cohort/course/policy, or post-cutoff PASS. | Re-issue fresh valid attestation only if policy scope is right. |
| `503` | `TEMPORARILY_UNAVAILABLE` | Transient RPC, DB, or verifier execution outage. | **Safe to retry with the exact same `decisionId` and signature.** |

## 2. Running the Simulated Integrator Demo

```bash
npm run demo:b2b
```

The demo (`apps/web/scripts/b2b-integrator-demo.ts`) executes the thin SDK directly against `respondToB2bAttestation` and verifies:
1. Valid signed `PASS` -> `201 ACCEPTED` (1 confirmed decision).
2. Identical replay -> `200 REPLAYED` (same `reviewDecisionId`, 0 duplicate decisions).
3. Transient `503` on a second commitment -> automatic SDK retry with the same `decisionId` succeeds on attempt 2 (`201 ACCEPTED`).
4. Tampered signature (`401`), revoked issuer (`403`), conflicting replay (`409`), and policy mismatch (`422`) -> all rejected on attempt 1 with 0 extra decisions created.

## 3. Remaining Work for Phase C Partner Integration

Before onboarding a real Web3 community or LMS partner in Phase C (per [Final Plan §11 & §13](lock-in-final-plan-v1.1.md#11-integrasi-b2b)):

1. **Issuer Registry Operations & Key Lifecycle**
   - Move issuer registry from static env JSON (`LOCKIN_B2B_ISSUER_REGISTRY_JSON`) into a versioned Postgres table (`b2b_issuers` + `b2b_issuer_keys`) with dual-key rotation overlap windows and operator audit trail.
   - Document and automate the **revocation runbook**: setting `status = 'REVOKED'` immediately rejects new attestations (`403 ISSUER_REVOKED`), preserves already-confirmed decisions, and flags still-`ACTIVE` commitments for Lock-In fallback mentor review or incident cancellation (`Final Plan §8`).
2. **Verifier Worker Integration & Transport Hardening**
   - **Done (Phase B follow-up):** `apps/web/scripts/worker.ts` (`apps/web/lib/server/b2b-worker.ts`) now executes `PENDING` `review_decisions` rows linked to `b2b_attestations` across all approved cohorts, enforces pre-cutoff wait for `PROVISIONAL_FAIL`, reconciles crash-recovery confirmations, isolates B2B rows from quiz auto-pass, and exposes execution status via `GET /v1/internal/b2b/attestations/{issuerId}/{decisionId}` behind constant-time `x-lockin-internal-key` verification.
   - **Remaining for Phase C:** per-issuer rate limiting, mTLS or per-partner scoped tokens (replacing the shared internal key before opening `/console`), and signed settlement status webhooks back to the partner.
3. **Public SDK Packaging & zkTLS Scope (Deferred to Phase C)**
   - **Public npm SDK (`@lock-in/b2b-sdk`)**: extract `apps/web/lib/b2b/attestation.ts` and `sdk.ts` into a versioned publishable package only after one partner completes a Devnet dry run and agrees to a pilot scope/pricing offer (`Final Plan §13`).
   - **zkTLS evaluation**: keep signed attestations as the default for cooperative partners; open a targeted zkTLS spike only when a concrete external learning platform cannot issue reliable signed attestations and the required source-evidence claim is clearly specified.
