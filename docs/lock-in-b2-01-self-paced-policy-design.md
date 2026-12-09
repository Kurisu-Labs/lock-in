# B2-01 Self-Paced Policy Design

**Owner:** Rakha

**Status:** Proposed for review. Local prototype parameters in this document are test fixtures.

Sprint 2 should prove that two learners can start at different times, receive different submission deadlines, each use one eligible extension, and settle their principal independently. The prototype uses synthetic data and a deterministic clock. The approved [Phase B workflow](lock-in-phase-b-sprints-2-6-workflow-proposal.md) assigns design, implementation, and the demo to one owner.

## Current behavior

- The existing v1 and v2 open instructions copy the cohort course deadline into each commitment's `cutoff_at`. The commitment also stores `locked_at` and `review_due_at`. [Current program instructions](../programs/lock-in/src/lib.rs)
- The submission service reads the commitment cutoff. It rejects a new submission recorded at or after cutoff and retains the existing idempotent receipt behavior. The program verifies that a PASS submission was recorded before cutoff. [Submission service](../apps/web/lib/server/submission-service.ts) · [Commitment state machine](../programs/lock-in/src/state.rs)
- Withdrawal moves the cutoff to the withdrawal time. Review timeout can produce a full principal refund. Principal settlement can run per commitment. [Final Plan settlement](lock-in-final-plan-v1.1.md#settlement-pilot-per-commitment)
- The v2 bonus pool finalizes after enrollment closes and all commitments settle. A self-paced bonus pool needs a separate product decision about its membership and deadline. [Bonus pool design](lock-in-v1.2-bonus-pool-design.md#tenggat-dan-finalisasi-pool)

## Proposed timing policy

| Rule | Local prototype behavior |
| --- | --- |
| Start | The learner's successful lock records `lockedAt`. The prototype takes that value from the fixture clock. A future on-chain version would use Solana's clock when locking. |
| Enrollment close | Enrollment close stops new locks. A learner who already locked follows their individual cutoff. |
| Base cutoff | `lockedAt + courseDurationSeconds`. A new submission is accepted while its receipt time is strictly before the effective cutoff. |
| Extension | The learner can use one free extension while the commitment is active and has no withdrawal, before the current cutoff. Confirming the extension adds `extensionSeconds` to the current cutoff and records `extensionUsedAt` once. |
| Review deadline | `effectiveCutoffAt + reviewSeconds`. A valid extension recalculates this deadline with the new cutoff. A rejected or duplicate extension leaves both times intact. |
| Withdrawal | A valid withdrawal ends submissions at the withdrawal time and recalculates the review deadline from that time. A withdrawn commitment is ineligible for an extension. |
| Appeal | The appeal window follows the provisional fail decision. The appeal review window follows the appeal submission. Both use the existing lifecycle rules. |
| Settlement | A confirmed PASS or a review timeout that produces CANCELLED permits full principal refund for that learner. The local prototype uses zero slash so it can verify timing and accounting while PB-01 is on hold. An eligible caller can settle once, including when the worker is offline. |

Timestamps are integers in UTC seconds. A future program implementation should use checked arithmetic and preserve the existing strict cutoff boundary. An extension received exactly at cutoff is rejected. The learner sees the effective cutoff only after the extension is confirmed.

## Examples

The fixtures use a 14-day course, a 24-hour extension, and a 48-hour review window. Both learners lock 20 units of a synthetic test token. These values illustrate the timing rules.

| Learner | Start (UTC) | Initial cutoff (UTC) | Extension | Effective cutoff (UTC) | Review due (UTC) |
| --- | --- | --- | --- | --- | --- |
| A | 2027-01-05 10:00 | 2027-01-19 10:00 | Confirmed 2027-01-19 09:00 | 2027-01-20 10:00 | 2027-01-22 10:00 |
| B | 2027-01-05 12:00 | 2027-01-19 12:00 | Unused | 2027-01-19 12:00 | 2027-01-21 12:00 |

- A submission from learner A at 2027-01-20 09:59:59 UTC is eligible for review. A new submission at 10:00:00 UTC is late.
- An extension requested by learner B at 2027-01-19 12:00:00 UTC is rejected. The original cutoff and review deadline still apply.
- If learner B receives PASS first, B can recover the 20-unit principal while A remains active. If A's initial review expires, the simulation can finalize CANCELLED and issue one full refund.

## Implementation sequence

1. Build the local timing and state fixture in B2-02. Inject time explicitly and cover the two learners, the first extension, a duplicate extension, exact cutoff, withdrawal, and review timeout.
2. Show the effective cutoff, extension status, final outcome, and principal disposition in the B2-03 demo. Render one small local view or CLI report from the same state as the fixture.
3. Review any real program integration separately once the prototype gives both owners a concrete example. A versioned policy or an extension receipt would affect ownership, state, and IDL. Decide the representation and compatibility rules before modifying existing commitment accounts or deployed instructions.

## Sprint 2 execution plan

| Stage | Work | Exit evidence |
| --- | --- | --- |
| **B2-01 · Policy** | Confirm the timing examples and document the ownership, cutoff, extension, and refund rules. Keep fixture values separate from future policy defaults. | The policy and its assumptions are recorded in [PR #35](https://github.com/Kurisu-Labs/lock-in/pull/35). |
| **B2-02 · Start and extension** | Implement a local TypeScript model with an injected UTC clock. Compute the initial cutoff and review deadline when each learner locks. Allow one extension from the existing cutoff when the learner is authorized, active, and still within the window. Return the two effective timestamps and the extension timestamp together. | Tests prove two start times, the first extension, and stable timestamps after a duplicate, a wrong-wallet request, withdrawal, or a request exactly at cutoff. |
| **B2-02 · Submission and refund** | Apply the effective cutoff to receipt acceptance. Keep the original receipt on replay. Model final PASS and timeout cancellation, with a full principal refund once per learner and a small ledger in atomic token units. | Test the second before cutoff, cutoff itself, receipt replay, review timeout, refund while the other learner is still active, and repeated settlement. |
| **B2-03 · Demo and handoff** | Add a small CLI report over the same model. Show each learner's effective cutoff, extension status, final outcome, and balance changes. Include the commands and output in one implementation PR. | Learner B receives one refund while A remains active. A can later settle independently. The demo ledger reconciles and the automated checks pass. |

The proposed files are `apps/web/scripts/self-paced-model.ts` for the prototype state transitions, `apps/web/scripts/self-paced-demo.ts` for the two-learner example and report, and `apps/web/tests/self-paced-model.test.ts` for the timing and accounting checks. Use the existing npm workspace and `tsx` setup. Run the demo from the repository root with `node --import tsx apps/web/scripts/self-paced-demo.ts` once the script exists. Run `npm run check` and `npm run test:web` before requesting review.

Rakha owns B2-02 and B2-03 together. The local model and CLI can proceed without a shared API or IDL change. Arya can continue credential or reputation work in parallel and review the demo's learner-facing deadlines when useful.

## Prototype demo

From the repository root:

```sh
node --import tsx apps/web/scripts/self-paced-demo.ts
node --import tsx --test apps/web/tests/self-paced-model.test.ts
```

The demo first shows learner B settled as PASS with 20 synthetic token units returned, while learner A remains active with 20 units in the vault. After A's review timeout, A settles as CANCELLED with a full refund. The final reconciliation is `40.00 locked = 40.00 refunded + 0.00 in vault`.

The model uses one receipt per commitment and handles PASS and timeout cancellation for this demo. Evidence checks, time transitions, and settlement use the same state in both the CLI and tests.

## Acceptance checks

- Learners starting two hours apart receive cutoffs two hours apart. Enrollment close does not rewrite either clock.
- An eligible first extension updates cutoff and review due atomically in the model. A repeated, late, withdrawn, or wrong-owner request leaves both timestamps unchanged.
- A receipt just before cutoff remains eligible. One at cutoff is rejected. A retry retains its original receipt.
- The demo can show a PASS refund or timeout refund for one learner while another learner remains active. A repeated settlement produces no second payout.
- The same effective cutoff is used for display and submission checks. Existing cohort policy and settlement paths keep their current contract during the prototype.

PB-01 owns the follow-up decisions about self-paced bonus funding, slash, and reserve. Its hold applies to those changes. The timing prototype can proceed with synthetic inputs.
