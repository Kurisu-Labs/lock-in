# Lock-In

Lock-In is an English-first study commitment app backed by a Solana escrow program. The A0 workspace runs locally with synthetic fixtures. The Phase A pilot uses one course, one invited cohort, and test tokens on Solana Devnet.

## Local web and contract checks

Use Node.js 24.13.0 and npm 11.6.2. From the repository root:

```sh
npm ci
npm run check
npm run build
npm run dev
```

Open http://localhost:3000. The home page reads the shared mock course. The mock and its checks run with no database, wallet, RPC, or environment file. The Next.js app lives in `apps/web`. Phase A uses its route handlers for the private API and PostgreSQL for sessions, submissions, decisions, and synchronization. The settings in [`.env.example`](.env.example) are for implementation in A4, when the app can load them from `apps/web/.env.local`.

The local validator is the program test environment. Solana Devnet is the integration environment. Phantom's desktop browser extension is the reference wallet for A4, using a dedicated test wallet under the learner's control. Program, test mint, and cohort addresses for actual devnet integration are filled in after A1 prepares and verifies them. The fixture addresses and signatures are synthetic. [Phantom Solana integration](https://docs.phantom.com/solana/integrating-phantom)

## Program and IDL

The bootstrap was verified with Rust 1.96.1 and `rustfmt`, Solana CLI 4.3.2, `cargo-build-sbf` 4.4.0 with platform-tools v1.57, and Anchor CLI 1.2.2. From the repository root:

```sh
npm run program:check
npm run program:build
```

The bootstrap crate in `programs/lock-in` builds an empty program. The build uses a placeholder program ID and emits `target/idl/lock_in.json` and `target/types/lock_in.ts`. A1 assigns the program keypair, syncs the program ID for local tests, and drops the bootstrap build's `--ignore-keys` flag. A then shares the generated IDL and TypeScript type for app integration, versioned with the program source. B uses those artifacts with the matching Anchor TypeScript client (`@anchor-lang/core` 1.2.2 for this bootstrap). A and B review IDL changes together before wiring transactions. [Anchor IDL](https://www.anchor-lang.com/docs/basics/idl)

## Shared contract and fixtures

- [OpenAPI](contracts/lock-in-phase-a.openapi.yaml) defines the app HTTP interface. B owns the provider and A reviews the chain fields and state transitions. After an agreed change, run `npm run contract:types` to regenerate `apps/web/lib/generated/phase-a.ts`, then `npm run contract:check`.
- [HTTP fixtures](contracts/fixtures/http.json) provide operation IDs, statuses, headers, and bodies for the course, wallet auth, dashboard states, and submission handling. A3 can consume the response bodies directly. A4 uses the same examples to verify provider responses, including an eligible wallet without a commitment, chain unavailability, and idempotent replay.
- [Settlement fixtures](contracts/fixtures/settlement.json) give A1 and A2 the pilot policy defaults and expected refund/slash results as decimal strings. Each case names its matching HTTP projection so A5 can compare program and app evidence.

## Product and backlog

- [Phase A PRD](docs/prd.md)
- [Final Plan v1.1](docs/lock-in-final-plan-v1.1.md)
- [Development Handoff](docs/development-handoff.md)
- [Backlog A0–A6 and GitHub issue links](docs/backlog.md)

Phase A covers local simulation and devnet. Activation of real funds requires the legal and privacy, security, and operational gates for the specific mode and program version. Paid modes, external integrations, pooled rewards, and further features follow their own gates. [Final Plan §12](docs/lock-in-final-plan-v1.1.md#12-risiko-dan-legal) · [Final Plan §13](docs/lock-in-final-plan-v1.1.md#13-scope-mvp)
