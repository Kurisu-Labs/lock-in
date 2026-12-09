# Sprint 6 Payment Ledger Prototype

This is the local ledger foundation for [B6-02](lock-in-phase-b-backlog.md#b6-02--simulator-saldo-dan-rekonsiliasi). It lets the team compare example payment flows while PB-01 is on hold.

## Model

The ledger tracks course price, learner stake, and sponsor cashback in separate streams. Each stream keeps balances for the learner, creator, sponsor, escrow, and reserve. Transfers debit and credit parties within the same funding stream using integer atomic units.

Each transfer batch has an operation ID. The ledger applies the full batch together. An exact retry returns the existing result without moving balances. Reusing an ID with different transfers returns an idempotency conflict. A failed batch leaves balances and the list of recorded operation IDs intact.

The demo supplies explicit synthetic transfers for PASS, FAIL, withdrawal, and timeout. The amounts and destinations are illustrative inputs. PB-01 and B6-01 determine the product's reward, slash, cashback, and refund policy.

## Run locally

```sh
node --import tsx apps/web/scripts/payment-ledger-demo.ts
node --import tsx --test apps/web/tests/payment-ledger.test.ts
```

The CLI prints each transfer, opening and closing totals by stream, and closing balances by party. The examples reconcile 35 units for paid + cashback and 55 units for each hybrid scenario. Each example ends with an empty escrow and a retry that leaves balances intact.

The prototype runs in memory with synthetic balances. It can accept the approved funds-flow scenarios after B6-01.
