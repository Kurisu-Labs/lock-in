# Lock-In internal Admin on Devnet

Admin lives under `/admin` in the Protocol app. Sign in with an allowlisted Phantom wallet. The Learn and Protocol roles are assigned independently. Partner email accounts and learner sessions do not grant admin access.

## Configuration

- Set `LOCKIN_ADMIN_WALLETS_JSON` in the Learn server environment to a JSON object such as `{"<Solana public key>":["learn","protocol"]}`.
- Set `LOCKIN_PROTOCOL_ORIGIN` in Learn to the Protocol origin. Set `LOCKIN_API_ORIGIN` in Protocol to the Learn origin for the same-origin `/v1/admin/*` rewrite.
- Run `npm run db:migrate` on the Devnet test database to install the Learn review jobs table (012). Use the existing Devnet worker with the verifier for the configured Learn policy. Before enabling partner applications, apply the issuer migration (011) from the onboarding work.
- Keep the worker verifier key in the worker environment. Admin wallets sign only the login message.

## Learn

The queue shows commitments for the policy configured in Learn. Admins can open the submitted artifact, queue a PASS for an eligible artifact submission, unlock an eligible retake before cutoff, or queue a provisional fail between cutoff and the review deadline. PASS is tied to the exact submission displayed in the queue. The worker checks the chain and records the decision only when the signed transaction is confirmed. The current CLI handles other review actions, including appeal decisions. On-chain auto-pass rules remain in effect.

## Protocol and partner onboarding

1. The partner registers through the Console. The signup transaction creates an issuer in `PENDING_APPROVAL` and a corresponding partner user.
2. Protocol administrators approve or reject a pending application. Rejection requires a reason. An active issuer can be revoked.
3. Approval enables email sign-in. Console setup remains responsible for registering the Ed25519 signing key, creating a per-issuer API credential, and verifying ownership and scope of the Devnet policy before enabling integrations.
4. A revoked issuer loses Console access and new attestation intake. Attestations already accepted remain in the execution history, and in-flight work follows the existing worker rules.

### Shared database contract

Onboarding owns migration 011, signup, setup, and per-issuer API credential authorization. Admin owns the review actions and the database-backed issuer lookup shared by Console authentication and attestation validation.

- Use `public.b2b_issuers` with the proposed text issuer ID and text status. Scope fields `allowed_clusters`, `allowed_cohort_addresses`, `allowed_course_ids`, and `allowed_policy_versions` are PostgreSQL text arrays. Use `timestamptz` for lifecycle timestamps. Set `approved_by` to the admin wallet public key.
- Keep `signing_public_key`, `api_key_hash`, and `api_key_prefix` nullable before setup. Store only the API key hash and its display prefix. Ship endpoint authorization for per-issuer keys with setup. The present attestation endpoint still uses the internal key.
- Generate issuer IDs server-side. Reserve existing environment issuer IDs during signup. Backfill any existing partner user issuer IDs before adding the foreign key.
- Issuers present in the database override environment records. Pending and rejected issuers cannot use Console sessions or attestations. An approved issuer without a signing key can enter Console setup but cannot sign an accepted attestation. Legacy environment-only issuers remain visible and use the existing operator procedures.
