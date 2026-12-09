# B4-01 — Internal B2B Signed Attestation Contract

**Status:** Agreed prototype contract (Phase B Sprint 4)
**Owner:** Arya (end-to-end owner per [Phase B Sprints 2–6 Workflow Proposal](lock-in-phase-b-sprints-2-6-workflow-proposal.md))
**References:** [Final Plan §11 (B2B Integration)](lock-in-final-plan-v1.1.md#11-integrasi-b2b), [OpenAPI Contract](../contracts/lock-in-phase-a.openapi.yaml), [Shared B2B Fixtures](../contracts/fixtures/b2b-attestations.json)

## 1. Purpose and Scope

This document defines the signed-attestation contract for Lock-In's internal B2B verifier prototype (`POST /v1/internal/b2b/attestations`). A cooperative external platform (simulated integrator in Phase B; pilot partner in Phase C) signs a deterministic evaluation decision for an existing Devnet commitment and submits it to Lock-In.

Lock-In verifies the registered issuer, Ed25519 signature, domain/cluster, expiration window, replay state, and on-chain commitment/policy scope before forwarding a valid decision through Lock-In's existing verifier pipeline (`review_decisions` -> `record_pass` or `record_provisional_fail`).

**Out of scope for Phase B:** real funds, public partner onboarding, public npm SDK publication, and zkTLS (reserved for Phase C when a partner cannot issue signed attestations).

## 2. Attestation Payload Schema (`version: "1"`)

Every submission sends `{ attestation, signature }`:

| Field | Type | Constraints / Binding |
| --- | --- | --- |
| `version` | `const "1"` | Attestation format version. |
| `domain` | `const "lock-in.b2b.attestation.v1"` | Domain separator preventing cross-protocol signature reuse. |
| `cluster` | `"devnet" \| "localnet"` | Solana cluster scope. Must match server runtime cluster (`devnet` in Devnet simulation). |
| `issuerId` | `string` (`^[a-z0-9][a-z0-9-]{2,63}$`) | Registered integrator identifier mapped to an Ed25519 public key and allowed cohort/course scope. |
| `decisionId` | UUID v4 | Unique decision identity chosen by the issuer for idempotent retries and replay detection. |
| `commitmentAddress` | Solana Base58 `PublicKey` | Official Lock-In Commitment PDA on Solana. |
| `learnerWallet` | Solana Base58 `PublicKey` | Must match `commitment.learner` on-chain. |
| `cohortAddress` | Solana Base58 `PublicKey` | Must match `commitment.cohort` on-chain and issuer scope. |
| `cohortId` | UUID | Must match `cohort.cohortId` on-chain. |
| `courseId` | UUID | Must match the approved course ID mapped to `cohortAddress` and issuer scope. |
| `policyVersion` | `"v1" \| "v2"` | Must match `cohort.policyVersion` on-chain and issuer scope. |
| `rubricVersion` | `string` (`1..64` chars, single-line) | Must match the approved course/cohort rubric version. |
| `outcome` | `"PASS" \| "PROVISIONAL_FAIL"` | Maps to Lock-In verifier actions `RECORD_PASS` (`PASS`) or `RECORD_PROVISIONAL_FAIL` (`FAIL`). |
| `reason` | `string` (`1..240` chars, single-line, no CR/LF) | Short learner/audit summary stored off-chain in `review_decisions.reason`. |
| `evaluatedAt` | RFC 3339 UTC seconds (`Z`) | When the integrator evaluated completion; must satisfy `lockedAt <= evaluatedAt <= chainNow` (and `evaluatedAt < cutoffAt` for `PASS`). |
| `issuedAt` | RFC 3339 UTC seconds (`Z`) | When the attestation was signed; must be `<= serverNow + 60s`. |
| `expiresAt` | RFC 3339 UTC seconds (`Z`) | Expiry timestamp; must satisfy `issuedAt < expiresAt`, `expiresAt - issuedAt <= 86400s` (24h max TTL), and `serverNow < expiresAt`. |
| `signature` | Standard Base64 (64-byte Ed25519) | `Ed25519(issuerPrivateKey, UTF8(canonicalBytes))`. |

## 3. Canonical Bytes to Sign

To eliminate JSON whitespace and key-ordering ambiguity across SDKs and languages, issuers sign an exact LF-delimited (`\n`) UTF-8 message:

```text
lock-in.b2b.attestation.v1
version:1
cluster:<cluster>
issuerId:<issuerId>
decisionId:<decisionId>
commitmentAddress:<commitmentAddress>
learnerWallet:<learnerWallet>
cohortAddress:<cohortAddress>
cohortId:<cohortId>
courseId:<courseId>
policyVersion:<policyVersion>
rubricVersion:<rubricVersion>
outcome:<outcome>
reason:<reason>
evaluatedAt:<evaluatedAt>
issuedAt:<issuedAt>
expiresAt:<expiresAt>
```

- Line separator is strictly `\n` (`0x0A`) with **no trailing newline**.
- Single-line validation (`^[^\r\n]+$`) on `reason` and `rubricVersion` guarantees line framing cannot be forged.
- `canonicalHash` is `SHA-256(UTF8(canonicalBytes))` encoded as lowercase 64-char hex, used to distinguish identical retries from conflicting replays.

## 4. Validation Order, Replay Rules, and Revocation

Validation fails closed and creates **zero** `review_decisions` or `b2b_attestations` rows on any rejection:

1. **Shape validation** -> invalid fields, unknown properties, or CR/LF injection return `400 BAD_REQUEST`.
2. **Issuer registry check** -> unknown `issuerId` returns `403 ISSUER_NOT_REGISTERED`; issuer with `status = "REVOKED"` returns `403 ISSUER_REVOKED`.
3. **Ed25519 verification** -> invalid signature against registered issuer `publicKey` returns `401 INVALID_ATTESTATION_SIGNATURE`.
4. **Cluster & expiry window** -> wrong cluster returns `422 POLICY_MISMATCH`; expired or invalid TTL/skew returns `422 ATTESTATION_EXPIRED`.
5. **Replay detection** keyed on `(issuerId, decisionId)`:
   - Existing record with **identical `canonicalHash`**: returns `200 OK` (`status: "REPLAYED"`, `replayed: true`) with the original decision ID and tx metadata. No duplicate decision or on-chain transaction is created.
   - Existing record with **different `canonicalHash`**: returns `409 Conflict` (`code: "ATTESTATION_CONFLICT"`). No new decision is created.
6. **Issuer scope & on-chain commitment binding** -> issuer must be authorized for `(cluster, cohortAddress, courseId, policyVersion)`. On-chain commitment must exist and be `ACTIVE` (else `409 COMMITMENT_NOT_ACTIVE`), and its `learner`, `cohort`, `cohortId`, `policyVersion`, `rubricVersion`, and evaluation window must match (else `422 POLICY_MISMATCH`). RPC/DB outages fail closed with `503 TEMPORARILY_UNAVAILABLE`.
7. **Single-decision guarantee per commitment** -> if the commitment already has a `PENDING` or `CONFIRMED` verifier decision from another `decisionId` or manual mentor review, return `409 COMMITMENT_ALREADY_DECIDED`.

### Revoked Issuer Policy (Final Plan §11)

- Revoking an issuer immediately blocks all new attestations (`403 ISSUER_REVOKED`).
- Previously confirmed on-chain decisions remain immutable audit records.
- Any still-`ACTIVE` commitments originally scoped to a revoked integrator fall back to Lock-In's manual mentor review queue or incident cancellation path (`Final Plan §8`), never leaving learner funds stranded.

## 5. Shared Contract Fixtures

Cryptographically verifiable fixtures are checked on every `npm run contract:check` run:

- [`contracts/fixtures/b2b-attestations.json`](../contracts/fixtures/b2b-attestations.json): deterministic test Ed25519 issuer registry (`active`, `revoked`) and signed fixtures covering `valid`, `identicalReplay`, `conflictingReplay`, `invalidSignature`, `unregisteredIssuer`, `revokedIssuer`, `expired`, and `policyMismatch`.
- [`contracts/fixtures/http.json`](../contracts/fixtures/http.json): OpenAPI-validated HTTP request/response pairs for `submitB2bAttestation`.
