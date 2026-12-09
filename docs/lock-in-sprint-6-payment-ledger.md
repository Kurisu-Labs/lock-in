# Sprint 6 payment ledger

This local ledger covers [B6-02](lock-in-phase-b-backlog.md#b6-02--reconcile-balances). The Hybrid fixtures use the approved [Devnet rules](lock-in-hybrid-devnet.md). Paid + cashback without a stake is a synthetic comparison while PB-01 is on hold.

## Model

The ledger tracks course price, learner stake, and sponsor cashback in separate streams. Each stream keeps balances for the learner, creator, sponsor, escrow, and reserve. Transfers debit and credit parties within the same funding stream using integer atomic units.

Each transfer batch has an operation ID. The ledger applies the full batch together. An exact retry returns the existing result without moving balances. Reusing an ID with different transfers returns an idempotency conflict. A failed batch leaves balances and the list of recorded operation IDs intact.

The demo includes Hybrid PASS, final FAIL, and cancellation after a review timeout. Its withdrawal fixture models the eventual cancellation after withdrawal and review timeout. The withdrawal request itself moves no funds. In the FAIL example, the ledger shows the 10 Test USDC slash at its eventual reserve destination after the v2 pool closes with a zero bonus cap and zero fee.

## Run locally

```sh
node --import tsx apps/web/scripts/payment-ledger-demo.ts
node --import tsx --test apps/web/tests/payment-ledger.test.ts
```

The CLI prints each transfer, opening and closing totals by stream, and closing balances by party. It reconciles 35 units for the synthetic paid + cashback example and 24 Test USDC for each Hybrid example. Each example ends with an empty escrow and a retry that leaves balances intact.
