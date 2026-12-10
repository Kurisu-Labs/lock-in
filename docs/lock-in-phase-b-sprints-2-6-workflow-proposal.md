# Phase B Sprints 2–6 Workflow Proposal

Give each feature one owner who can take it from design through integration, verification, and the PR. Rakha and Arya can each keep one feature in progress. Sprint numbers still identify roadmap outcomes. Start order follows actual dependencies.

This is a proposal for the team to review. The current [Phase B plan](lock-in-phase-b-development-plan.md) and [backlog](lock-in-phase-b-backlog.md) contain the original ownership assignments.

## Working agreement

1. Give each feature one owner, one demo outcome, and a short list of acceptance checks. The owner can implement the smallest useful server, app, or CLI changes needed for that outcome.
2. When two branches really share an interface, write down the input, output, and one fixture at the start. Both can work from that fixture. The owner makes routine choices within the agreed scope and records them in the PR.
3. Review the combined sprint deliverables once the sprint work is complete. Use the existing PR for that review and any follow-up fixes. While the completed sprint is in review, pick up the next independent ready item.
4. Bring decisions to both owners early when the change crosses a shared API or IDL boundary, changes signer authority or data visibility, or affects cutoff, settlement, or the movement of funds. Keep the question and a concrete proposal in one place. Only the affected work waits.
5. Use the applicable automated checks and record the outcome in the PR. Add a manual Devnet check when the feature needs on-chain evidence. Real-funds, partner, and pooled-reward gates follow the [Final Plan](lock-in-final-plan-v1.1.md#12-risiko-dan-legal).

## Ownership and deliverables

| Sprint | Owner | Smallest complete outcome | Input or decision that can block it |
| --- | --- | --- | --- |
| **2. Self-paced and extension** | **Rakha** | Two learners start at different times and get distinct cutoffs. Each can use one eligible extension, and principal refund follows the resulting deadline. Show state in the existing app or a local demo. | Agree on the time source, extension conditions, and any change to a shared policy or IDL. The principal-only prototype can proceed while pooled reward is on hold. |
| **3. Completion credential** | **Arya** | One opt-in, non-transferable credential in Devnet for an already verified PASS. Use one credential level and minimum metadata for the first version. | Review the issuer and authority model, data written on-chain, and how duplicate issuance is prevented. Use existing proof data from Sprint 1. |
| **4. B2B API and SDK prototype** | **Arya** | A simulated integrator uses a thin SDK client to send one signed result to an internal API. Lock-In verifies the result and records one decision. | Agree on the request, response, and proof scope. A real partner dry run belongs to Phase C. |
| **5. Reputation with one use** | **Arya** | Use verified course passes to determine access to one internal challenge. Show why a wallet qualifies and deduplicate completion records. | Choose the challenge and its eligibility threshold. Use existing verified PASS data. Credential issuance in Sprint 3 is optional for the demo. |
| **6. Payments simulation** | **Rakha** | Local ledger simulation for paid + cashback and hybrid, with fixtures and a reconciliation report. Keep examples clearly labeled as assumptions until the product rules are agreed. | PB-01 and the funds-flow decision determine the actual reward source, slash, refund, and payout rules. The ledger structure and balance invariants can be explored with synthetic inputs. |

Existing IDs can stay in the backlog. Group their implementation, fixtures, and demo under the feature owner. The other person reviews when their domain is affected. For example, Arya can review the self-paced deadline shown in the app, with Rakha carrying the feature through the demo.

## Sprint 4 proof methods

- **API and SDK.** Build one internal endpoint and a small reusable caller. The simulated integrator submits a signed result for an existing test commitment and receives an accepted or rejected outcome.
- **Verifier.** Check the registered issuer, signature, policy, commitment, expiration, and replay rules. Apply a valid result through the existing verifier workflow.
- **zkTLS.** Evaluate it when a concrete external platform cannot issue a reliable signed attestation. Verify what the source evidence proves and apply the course criteria before recording a decision. Keep the first Sprint 4 acceptance check on the signed-attestation path. A zkTLS spike can be added once the source and evidence requirements are known. [Final Plan verification and integrations](lock-in-final-plan-v1.1.md#11-integrasi-b2b)

## Parallel start

- **Rakha starts Sprint 2.** Write the start time, effective cutoff, extension, and refund rules with two concrete learner examples. Then run a local prototype and keep the design, implementation, and demo in one ownership chain.
- **Arya starts Sprint 3.** Design the opt-in credential using Sprint 1 proof data. If issuer decisions need more time, start Sprint 5 using the same verified PASS data.
- **After those starts**, Arya owns the B2B API and SDK prototype, including its internal verifier integration and demo. Rakha can review verifier authority and decision scope. Arya can pick Sprint 4 or Sprint 5 based on which continuation is ready.
- **Rakha can explore the Sprint 6 ledger** with synthetic inputs while payment policy decisions are on hold.
- **PB-01 defines the open self-paced Devnet reward.** The [recorded decision](lock-in-protocol-site-handoff.md#pb-01-decision-for-open-self-paced-learn) covers the fixed 10% bonus and its funding. Broader payment and refund rules still need their own decisions.

## Example of a blocking review note

> The extension proposal changes the on-chain cutoff and the API deadline shown to learners. Please agree on whether requests received exactly at cutoff are accepted. I propose rejecting them at cutoff, matching the current submission boundary. The prototype for two independent start times can continue.

This keeps the decision focused on the one contract behavior another owner needs. The working branch and the next ready task do not depend on a second handoff.
