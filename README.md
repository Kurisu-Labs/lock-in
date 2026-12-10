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

Open http://localhost:3000. By default (`LOCKIN_MODE=mock`), the app runs with shared contract fixtures and needs no database, wallet, RPC, or environment file. The Next.js app lives in `apps/web`. Phase A uses its route handlers (`/v1/*`) for the private API and PostgreSQL (Supabase or local Postgres) for sessions, submissions, decisions, snapshots, and reminders.

### Live Devnet mode, migrations, and ops tools (A4)

Copy [`.env.example`](.env.example) to `apps/web/.env.local`, set `LOCKIN_MODE=live`, `NEXT_PUBLIC_LOCKIN_MODE=live`, `LOCKIN_DATABASE_URL`, `LOCKIN_SESSION_SECRET`, `LOCKIN_COHORT_ADDRESS`, and `LOCKIN_TEST_MINT`, then run:

```sh
npm run db:migrate
npm run test:web
npm run ops -- --help
npm run worker -- --once
```

The local validator is the program test environment. Solana Devnet is the integration environment. Phantom's desktop browser extension is the reference wallet for A4, using a dedicated test wallet under the learner's control. Program, test mint, and cohort addresses for actual devnet integration are filled in after A1 prepares and verifies them. The fixture addresses and signatures are synthetic. [Phantom Solana integration](https://docs.phantom.com/solana/integrating-phantom)

## Program and IDL

The bootstrap was verified with Rust 1.96.1 and `rustfmt`, Solana CLI 4.3.2, `cargo-build-sbf` 4.4.0 with platform-tools v1.57, and Anchor CLI 1.2.2. From the repository root:

```sh
npm run program:check
npm run program:build
npm run program:test
```

The local validator test provisions a six-decimal SPL test mint and checks pass, unappealed failure, and overturned appeal against the shared settlement fixtures. Use the [program handoff](docs/program-a1.md) for the generated client files, PDA seeds, and test evidence.

## Shared contract and fixtures

- [OpenAPI](contracts/lock-in-phase-a.openapi.yaml) defines the app HTTP interface. B owns the provider and A reviews the chain fields and state transitions. After an agreed change, run `npm run contract:types` to regenerate `apps/web/lib/generated/phase-a.ts`, then `npm run contract:check`.
- [HTTP fixtures](contracts/fixtures/http.json) provide operation IDs, statuses, headers, and bodies for the course, wallet auth, dashboard states, and submission handling. A3 can consume the response bodies directly. A4 uses the same examples to verify provider responses, including an eligible wallet without a commitment, chain unavailability, and idempotent replay.
- [Settlement fixtures](contracts/fixtures/settlement.json) give A1 and A2 the pilot policy defaults and expected refund/slash results as decimal strings. Each case names its matching HTTP projection so A5 can compare program and app evidence.

## Product and backlog

- [Protocol site handoff and open self-paced Devnet reward decision](docs/lock-in-protocol-site-handoff.md)
- [Phase B backlog](docs/lock-in-phase-b-backlog.md)
- [Development plan v1.2 and batch backlog](docs/lock-in-plan-v1.2.md)
- [Phase A PRD](docs/prd.md)
- [Final Plan v1.1](docs/lock-in-final-plan-v1.1.md)
- [Development Handoff](docs/development-handoff.md)
- [Backlog A0–A6 and GitHub issue links](docs/backlog.md)

Phase A covers local simulation and devnet. Activation of real funds requires the legal and privacy, security, and operational gates for the specific mode and program version. Paid modes, external integrations, pooled rewards, and further features follow their own gates. [Final Plan §12](docs/lock-in-final-plan-v1.1.md#12-risiko-dan-legal) · [Final Plan §13](docs/lock-in-final-plan-v1.1.md#13-scope-mvp)
