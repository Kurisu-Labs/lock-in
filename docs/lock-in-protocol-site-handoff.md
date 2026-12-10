# Lock-In Protocol site handoff

Arya owns the Protocol frontend. Rakha owns the self-paced learner flow and fixed bonus in Lock-In Learn. The two tracks can start independently on the current repository.

## Frontend boundaries

| Frontend | Workspace | Purpose |
| --- | --- | --- |
| Lock-In Protocol | New `apps/protocol` | Public protocol homepage, showcase, and integration docs. A signed-in partner console can live here later. |
| Lock-In Learn | Existing `apps/web` | First consumer of the protocol. Learners take Solana Foundations and see their commitment, outcome, refund, and bonus. |

Keep the protocol program, API, and worker shared. The protocol site can ship as a public frontend without a second backend, partner authentication, or access to Learn's server credentials.

## Visual direction

Use [Maroon Ledger, Warm Hands](../DESIGN.md) for both frontends. Carry over the wordmark, maroon and warm neutral color tokens, typography, and focus styles. For Protocol, use a calmer layout with wider reading columns on the homepage and a narrow text column in Docs. Use the same borders and panels. Keep the learner progress and celebration components in Learn.

Use **Protocol**, **Showcase**, and **Docs** as the public navigation. Make **Read the integration guide** the primary action on the homepage. Present the flow in three steps: set commitment terms, verify a result, and settle. Use the Learn card as the first showcase. Label evidence as Devnet and keep transaction and runbook links next to the claims they support.

## Start here

1. Create the Protocol homepage. Describe the organizer's job in plain terms. Set commitment rules, receive a verified result, and settle according to those rules. Link to the integration docs and Learn.
2. Add `/showcase`. Show Lock-In Learn as the first consumer. **Try Lock-In Learn** should open [the current Learn deployment](https://lock-in-omega-ten.vercel.app/courses). Add an external card when the partner and its link are confirmed.
3. Add `/docs`. Publish a short overview and a repo-local quickstart adapted from the [internal integrator guide](lock-in-b4-03-b2b-integrator-guide-and-phase-c-notes.md). The quickstart runs after cloning and installing with `npm ci`. Use `npm run demo:b2b` for the in-memory simulation. The deployed attestation endpoint returns 503 until its verifier worker can execute decisions.
4. Leave the console out of the first release. Once the integration works on Devnet, add a signed-in `/console` with a commitment list and detail view. Start with result, refund, and bonus status. Enforce program ownership on the server before a partner can see its records.

## Connection to Learn

The public homepage and showcase link to Learn. They need no shared login. Use [the learner API contract](../contracts/lock-in-phase-a.openapi.yaml) for terminology. Learn and the eventual console should read the same commitment and settlement records. Avoid inventing partner endpoints or copying refund logic into the Protocol frontend.

### PB-01 decision for open self-paced Learn

Rakha and Arya approved a fixed bonus of **10% of the locked deposit** for open self-paced Learn on Devnet. The program rounds down to the smallest token unit. Lock-In funds the first reward pool. Sponsors can top up the vault, and deductions from final failures replenish the same pool.

- At lock, the pool reserves the full bonus. When the available balance cannot cover another reservation, learners can still read lessons and take practice quizzes. New deposits resume when the pool has enough funds.
- On PASS, Learn returns the deposit and pays the reserved bonus. On final FAIL, the learner receives the remaining deposit and the pool receives the deduction. On cancellation, the learner receives the full deposit. FAIL and cancellation release the unused reservation.
- The fixed bonus uses **an additive open-course policy in program v2 on the same program ID**, with new IDL instructions and reward accounts. The 20% cap from [PR #45](https://github.com/Kurisu-Labs/lock-in/pull/45) belongs to the earlier self-paced demo policy. It does not apply to the new open course. [Implementation and finalized Devnet evidence](https://github.com/Kurisu-Labs/lock-in/pull/47)

This decision covers the open self-paced Test USDC mode. Other payment modes, the final early-withdrawal policy, and real-funds activation remain open.

## Workspace and deployment

Use `@lock-in/protocol` for the new workspace and include it in the root build and check workflow. Keep the existing `@lock-in/web` build and deployment available independently. The Protocol frontend will use a separate Vercel project rooted at `apps/protocol` after the first app PR exists.

## First PR acceptance

- The Protocol homepage, Showcase, and Docs render in English and link to one another on desktop and mobile.
- The Learn showcase opens the existing app. The public site displays verified facts and confirmed partners.
- The docs distinguish the runnable SDK simulation from the live Devnet integration that still needs worker support.
- `apps/web` continues to build and deploy on its own.
