# Lock-In Phase B — B3-01 Completion Credential (SBT) Design

- **Status:** Proposed for joint review before B3-02 and B3-03 implementation.
- **Owner:** Arya (end-to-end Sprint 3 per [Phase B workflow proposal](lock-in-phase-b-sprints-2-6-workflow-proposal.md)).
- **Cross-review focus (Rakha):** Issuer and authority model, on-chain data visibility, duplicate-issuance prevention, and additive HTTP contract.

## 1. Goal and Scope

Issue one **opt-in, non-transferable completion credential** on Solana Devnet for a learner who already has a confirmed `PASS` (`FINAL/PASS` or `SETTLED/PASS`) on an approved Lock-In cohort, reusing the existing v1.2 / Sprint 1 PASS verification baseline (`apps/web/lib/server/pass-proof.ts`).

- **No changes to `programs/lock-in` or Anchor IDL.** Sprint 3 stays fully decoupled from Rakha's Sprint 2 self-paced escrow work.
- **No new npm packages.** Uses the already-installed `@solana/spl-token` (`0.4.14`), `@solana/spl-token-metadata`, and `@solana/web3.js` (`1.98.4`).
- **Baseline credential level:** One level (`PASS`) with minimum public metadata. Grade tiers remain deferred until rubric thresholds and learner utility are agreed upon ([Final Plan §9](lock-in-final-plan-v1.1.md#9-credential-dan-reputasi)).

## 2. On-Chain Mechanism (SPL Token-2022 Non-Transferable Mint)

Each completion credential is a **Token-2022** (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`) single-supply NFT (`decimals = 0`, `supply = 1`) with three native extensions:

1. **`ExtensionType.NonTransferable`**: Enforced directly by the Solana Token-2022 runtime. Any `transfer` or `transferChecked` instruction on the recipient's Token-2022 ATA fails on-chain.
2. **`ExtensionType.MetadataPointer`**: Points to the mint account itself (`metadataAddress = mintAddress`) with `authority = null` at creation so the pointer can never be repointed.
3. **Embedded `TokenMetadata`**: Stores minimal verifiable credential fields directly on-chain (no IPFS/Arweave dependency), with `updateAuthority` revoked to `null` in the same transaction.

### Atomic Issuance Transaction Layout

All setup, metadata writes, minting, and authority revocations execute in **one atomic Solana transaction** (verified locally at `1114` signed bytes, safely below Solana's `1232`-byte packet limit):

1. `SystemProgram.createAccount` for `mintAddress` with `space = getMintLen([NonTransferable, MetadataPointer])` (`238` bytes) and `lamports = getMinimumBalanceForRentExemption(mintLen + metadataLen)` (pre-funded upfront so metadata TLV reallocations succeed atomically).
2. `initializeNonTransferableMint(mint)`.
3. `initializeMetadataPointer(mint, authority = null, metadataAddress = mint)`.
4. `initializeMint2(mint, decimals = 0, mintAuthority = issuer, freezeAuthority = null)`.
5. `tokenMetadata.initialize(mint, name, symbol, uri, mintAuthority = issuer, updateAuthority = issuer)`.
6. `tokenMetadata.updateField` for each minimal `additionalMetadata` key-value pair.
7. `createAssociatedTokenAccount(payer = issuer, ata = recipientAta, owner = recipientWallet, mint, TOKEN_2022_PROGRAM_ID)`.
8. `mintTo(mint, recipientAta, authority = issuer, amount = 1)`.
9. `setAuthority(mint, currentAuthority = issuer, MintTokens, newAuthority = null)` — locks supply at `1` forever.
10. `tokenMetadata.updateAuthority(metadata = mint, oldAuthority = issuer, newAuthority = null)` — locks metadata immutable forever.

Because every instruction runs atomically, a mint can never exist in a half-initialized, mutable, or un-revoked state.

## 3. Issuer, Authority, Recipient, and Opt-In Rules

| Concern | Design Decision |
| --- | --- |
| **Issuer keypair** | Dedicated Devnet signer configured via `LOCKIN_CREDENTIAL_ISSUER_SECRET_KEY` (public key `LOCKIN_CREDENTIAL_ISSUER_ADDRESS`). Must be distinct from `operator`, `verifier`, `appealReviewer`, and `reserve` addresses. |
| **Fee payer** | Server issuer keypair pays Devnet rent + tx fee (~0.004 SOL per test credential) after verifying session and on-chain PASS proof. Learner does not need extra Devnet SOL or an additional wallet approval beyond their authenticated Phantom session and explicit opt-in confirmation. |
| **Post-mint authority** | `mintAuthority = null`, `freezeAuthority = null`, `MetadataPointer.authority = null`, `TokenMetadata.updateAuthority = null`. Even a later compromise of the issuer keypair cannot mint copies or alter existing credentials. |
| **Opt-in only** | Credentials are **never** auto-minted by the grading/settlement worker. Issuance happens only when the authenticated learner explicitly confirms opt-in on `/verify/[id]` (after reading the public on-chain data disclosure) and submits `POST /v1/me/credentials`. Canceling the modal makes zero network or chain requests. |
| **Recipient wallet (v1)** | Strictly the authenticated learner's own PASS wallet (`sessionWallet === proof.learnerWallet`). Minting to a different destination wallet is deferred to a later iteration where the alternate wallet also signs an ownership challenge. |
| **Credential ID & PASS link** | Canonical key: `commitmentAddress` (1:1 with the Lock-In Commitment PDA). On-chain asset ID: deterministic Token-2022 `mintAddress`. Linked directly to `/verify/[commitmentAddress]` via `uri` and `additionalMetadata.commitment`. |

## 4. Duplicate-Issuance Prevention and Crash Recovery

Duplicate issuance is blocked at **two independent layers** (database + deterministic on-chain address):

1. **Deterministic on-chain mint address:**
   - Derive `mintKeypair = Keypair.fromSeed(HMAC-SHA256(issuerSecretKeyBytes, "lockin-sbt-v1:" + commitmentAddress))`.
   - For a given `(issuer, commitmentAddress)`, Solana's `SystemProgram.createAccount` at `mintAddress` can succeed **at most once** on-chain, even across server crashes, network timeouts, or database resets.
   - `mintKeypair` signs only the one-shot creation transaction and holds zero post-mint authority.
2. **PostgreSQL idempotency & crash-safe lease (`006_completion_credentials.sql`):**
   - Table `completion_credentials` enforces `PRIMARY KEY (commitment_address)` and `UNIQUE (mint_address)` with columns `commitment_address`, `recipient_wallet`, `policy_address`, `course_id`, `issuer_pubkey`, `mint_address`, `recipient_ata`, `credential_level`, `status` (`PENDING` | `CONFIRMED` | `FAILED`), `tx_signature`, `error_message`, `pending_lease_id`, `created_at`, `updated_at`, `confirmed_at`.
   - Follows the atomic `PENDING` lease takeover and non-downgrade (`CONFIRMED` can never be overwritten to `FAILED`) pattern proven in v1.2 PR #19.
3. **Re-request and crash recovery behavior:**
   - **Already `CONFIRMED`:** Return `200 OK` with the existing credential (`alreadyIssued: true`); send no transaction.
   - **Fresh `PENDING` lease in flight:** Return `409 CREDENTIAL_ISSUANCE_IN_PROGRESS`.
   - **Stale `PENDING` lease or `FAILED` row:** Before sending any transaction, inspect `getAccountInfo(mintAddress)` on-chain. If the mint already exists and passes on-chain verification, reconcile the row to `CONFIRMED` and return `200 OK`. Otherwise retry atomically at the exact same deterministic `mintAddress`.
   - **Key rotation safety:** Active issuance uses `LOCKIN_CREDENTIAL_ISSUER_SECRET_KEY`; `PRIMARY KEY (commitment_address)` still blocks duplicate issuance across future issuer key rotations, and an optional `LOCKIN_CREDENTIAL_APPROVED_ISSUERS` list can retain retired issuer pubkeys for historical verification.
   - **No revocation/re-mint in v1:** Credentials are permanent and immutable because `FINAL/PASS` and `SETTLED/PASS` outcomes in Lock-In v1.2 have no post-PASS downgrade path.

## 5. On-Chain Verification (Preventing Forged Mints)

Reading `TokenMetadata` alone is not enough to trust an issuer string because anyone can create a Token-2022 mint and revoke `updateAuthority`. Independent verification therefore checks **all four conditions**:

1. **PASS proof validity:** The referenced `commitmentAddress` verifies as `FINAL/PASS` or `SETTLED/PASS` for `recipientWallet` on an approved cohort policy via `SolanaPassProofChainReader` (program owner + canonical Commitment & Policy PDAs).
2. **Token-2022 SBT invariants:** `mintAddress` is owned by `TOKEN_2022_PROGRAM_ID`, has `decimals = 0`, `supply = 1`, `mintAuthority = null`, `freezeAuthority = null`, `ExtensionType.NonTransferable` present, `MetadataPointer` pointing to itself with `authority = null`, `TokenMetadata.updateAuthority = null`, and `additionalMetadata` matches `schema`, `commitment`, `policy`, `course_id`, `passed_at`, and `level = "PASS"`.
3. **Recipient custody:** The recipient's Token-2022 ATA (`getAssociatedTokenAddressSync(mint, recipientWallet, false, TOKEN_2022_PROGRAM_ID)`) holds `amount = 1` with `NonTransferableAccount` active.
4. **Cryptographic issuer proof:** The mint's confirmed creation transaction on Solana Devnet (`meta.err = null`) was **signed by an approved Lock-In issuer address** (`LOCKIN_CREDENTIAL_ISSUER_ADDRESS` / `LOCKIN_CREDENTIAL_APPROVED_ISSUERS`) and executed `initializeMint2` / `mintTo` for `mintAddress`. Server-side lookup also verifies the deterministic mint derivation for active-issuer records.

## 6. Minimum Metadata and Privacy Boundary

### Written On-Chain (`TokenMetadata`)

| Field | Value / Constraint |
| --- | --- |
| `name` | `Lock-In: <courseTitle>` (bounded `<= 32` UTF-8 chars) |
| `symbol` | `LOCKIN` |
| `uri` | `<appOrigin>/verify/<commitmentAddress>` (bounded `<= 128` chars) |
| `additionalMetadata.schema` | `lockin-credential-v1` |
| `additionalMetadata.commitment` | Canonical Lock-In Commitment PDA (base58) |
| `additionalMetadata.policy` | Approved Cohort Policy PDA (base58) |
| `additionalMetadata.course_id` | Course UUID |
| `additionalMetadata.passed_at` | Finalized PASS timestamp (RFC3339 UTC, second precision) |
| `additionalMetadata.level` | `PASS` (single baseline level; tiers deferred) |

### Strictly Excluded from On-Chain Metadata and Public API Responses

- Raw quiz scores, quiz answers, attempt counts, and milestone breakdowns
- Project / artifact URLs and submission payloads
- Reviewer notes, provisional-fail history, or appeal arguments
- Learner email or any off-chain personal identifiers

Before opting in, the UI discloses that wallet address, course identifier, cohort policy, commitment PDA, and PASS timestamp become permanently public on Solana Devnet.

## 7. Proposed Additive HTTP Contract (for B3-02 / B3-03)

Both endpoints are additive to `contracts/lock-in-phase-a.openapi.yaml` and return `Cache-Control: no-store`:

1. **`GET /v1/proofs/{id}/credential`** (public read)
   - `200 OK`: `{ status: "NOT_ISSUED", commitmentAddress }` or `{ status: "ISSUED", credential: { commitmentAddress, mintAddress, recipientWallet, recipientAta, issuerAddress, policyAddress, courseId, courseTitle, level, passedAt, issuedAt, txSignature, mintExplorerUrl, txExplorerUrl, nonTransferableVerified: true } }`.
   - `404`: unknown or non-PASS proof (`COMMITMENT_NOT_FOUND`).
   - `503`: Devnet RPC or storage unavailable (`TEMPORARILY_UNAVAILABLE`).
2. **`POST /v1/me/credentials`** (authenticated Phantom session)
   - Request body: `{ commitmentAddress: PublicKey }`.
   - `201 Created`: newly minted credential (`alreadyIssued: false`).
   - `200 OK`: idempotent replay for an already-confirmed credential (`alreadyIssued: true`).
   - `401 UNAUTHENTICATED`: missing or expired wallet session.
   - `403 CREDENTIAL_FORBIDDEN`: commitment is not `FINAL/PASS` or `SETTLED/PASS`, not on an approved cohort policy, or belongs to a different wallet (`sessionWallet !== proof.learnerWallet`).
   - `404 COMMITMENT_NOT_FOUND`: commitment does not exist on-chain.
   - `409 CREDENTIAL_ISSUANCE_IN_PROGRESS`: another issuance request currently holds a fresh `PENDING` lease.
   - `503 TEMPORARILY_UNAVAILABLE`: RPC, DB, or issuer signer unavailable.

## 8. Planned Verification Matrix (B3-02 & B3-03)

- **Automated unit & service tests:**
  - Valid `FINAL/PASS` and `SETTLED/PASS` issuance (`201`) -> idempotent re-request (`200`, zero duplicate mints).
  - Rejection of another wallet's PASS (`403`), non-PASS / `FAIL` / `ACTIVE` commitments (`403`), unmapped cohort policy (`403`), invalid/unknown commitment ID (`400`/`404`), and missing/expired session (`401`).
  - Crash recovery: stale `PENDING` with already-minted on-chain account reconciles to `CONFIRMED` without sending a second tx; losing concurrent worker cannot downgrade `CONFIRMED`.
  - Privacy assertion: serialized on-chain metadata and API responses contain zero quiz answers, raw scores, artifact URLs, or reviewer notes.
  - Non-transferable check: attempting `transferChecked` on the minted Token-2022 ATA fails with Token-2022 `NonTransferable`.
- **Devnet proof & UI demo:**
  - Issue one real test credential on Solana Devnet for an existing Batch 5 PASS wallet (`6AoT...hjpD`, commitment `2UFft598...`), attempt a Devnet transfer to prove `NonTransferable` rejection, and record the mint address and tx signature.
  - Demo on `/verify/[id]` (mock & live): eligible PASS opting in, canceling opt-in (no tx), already-issued PASS showing verified credential + Explorer links, and non-owner viewing public verified credential without opt-in controls.

## 9. Decisions for Rakha's Review Before B3-02

Please confirm these three boundary decisions so B3-02 and B3-03 can proceed without rework:

1. **Token-2022 single atomic tx (no Anchor change):** Use native SPL Token-2022 (`NonTransferable` + immutable `MetadataPointer` + immutable `TokenMetadata`, verified at `1114` bytes <= `1232`) instead of adding instructions to `programs/lock-in`.
2. **Issuer separation & deterministic anti-duplicate model:** Use a dedicated Devnet issuer keypair (distinct from operator/verifier/appeal/reserve) + deterministic `mintAddress` via `HMAC-SHA256(issuerSecret, "lockin-sbt-v1:" + commitmentAddress)` + PostgreSQL `PRIMARY KEY (commitment_address)` + creation-tx issuer signer verification.
3. **Baseline scope:** Opt-in strictly to the authenticated PASS learner's own wallet (`sessionWallet === proof.learnerWallet`) and one baseline credential level (`level: "PASS"`, deferring grade tiers).
