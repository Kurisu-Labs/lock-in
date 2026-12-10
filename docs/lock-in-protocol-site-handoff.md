# Lock-In Protocol site handoff

Arya owns the Protocol frontend. Rakha owns the self-paced learner flow and fixed bonus in Lock-In Learn. The two tracks can start independently on the current repository.

## Frontend boundaries

| Frontend | Workspace | Purpose |
| --- | --- | --- |
| Lock-In Protocol | New `apps/protocol` | Public protocol homepage, showcase, and integration docs. A signed-in partner console can live here later. |
| Lock-In Learn | Existing `apps/web` | First consumer of the protocol. Learners take Solana Foundations and see their commitment, outcome, refund, and bonus. |

Keep the protocol program, API, and worker shared. The protocol site can ship as a public frontend without a second backend, partner authentication, or access to Learn's server credentials.

## Start here

1. Create the Protocol homepage. Describe the organizer's job in plain terms. Set commitment rules, receive a verified result, and settle according to those rules. Link to the integration docs and Learn.
2. Add `/showcase`. Show Lock-In Learn as the first consumer. **Try Lock-In Learn** should open [the current Learn deployment](https://lock-in-omega-ten.vercel.app/courses). Add an external card when the partner and its link are confirmed.
3. Add `/docs`. Publish a short overview and a runnable development quickstart adapted from the [internal integrator guide](lock-in-b4-03-b2b-integrator-guide-and-phase-c-notes.md). Use `npm run demo:b2b` to demonstrate a signed result, replay handling, and the SDK response in memory. The deployed attestation endpoint returns 503 until its verifier worker can execute decisions. Label that boundary in the quickstart.
4. Leave the console out of the first release. Once the integration works on Devnet, add a signed-in `/console` with a commitment list and detail view. Start with result, refund, and bonus status. Enforce program ownership on the server before a partner can see its records.

## Connection to Learn

The public homepage and showcase link to Learn. They need no shared login. Use [the learner API contract](../contracts/lock-in-phase-a.openapi.yaml) for terminology. Learn and the eventual console should read the same commitment and settlement records. Avoid inventing partner endpoints or copying refund logic into the Protocol frontend.

In the new Learn flow, a learner can start without waiting for an enrollment window. Starting reserves a bonus equal to 10% of the stake from a funded reward pool. PASS releases stake and pays the fixed bonus. Final FAIL sends the deducted portion to the same reward pool. The demo uses Test USDC on Devnet.

## First PR acceptance

- The Protocol homepage, Showcase, and Docs render in English and link to one another on desktop and mobile.
- The Learn showcase opens the existing app. The public site displays verified facts and confirmed partners.
- The docs distinguish the runnable SDK simulation from the live Devnet integration that still needs worker support.
- `apps/web` continues to build and deploy on its own.
