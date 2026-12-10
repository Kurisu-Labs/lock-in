import assert from "node:assert/strict";
import { formatUsdcAmount } from "../lib/format";
import { PaymentLedger } from "./payment-ledger";
import { paymentScenarios } from "./payment-ledger-scenarios";

const amount = (units: bigint) => formatUsdcAmount(units.toString(), 6);
const zero = BigInt(0);

console.log(
  "Payment ledger demo using synthetic balances and example allocations.",
);

for (const scenario of paymentScenarios) {
  console.log(`\n${scenario.offer} / ${scenario.outcome}`);
  const ledger = new PaymentLedger(scenario.opening);
  ledger.post(scenario.reserve);
  ledger.post(scenario.resolve);

  console.table(
    [scenario.reserve, scenario.resolve].flatMap((batch) =>
      batch.transfers.map((transfer) => ({
        batch: batch.id,
        stream: transfer.stream,
        from: transfer.from,
        to: transfer.to,
        amount: amount(transfer.amount),
      })),
    ),
  );

  const result = ledger.reconcile();
  assert.equal(ledger.post(scenario.resolve), "REPLAYED");
  assert.deepEqual(ledger.reconcile(), result);
  assert.equal(result.opening, result.closing);

  console.table(
    Object.entries(result.streams).map(([stream, balances]) => {
      assert.equal(balances.opening, balances.closing);
      assert.equal(balances.closingByParty.escrow, zero);
      return {
        stream,
        opening: amount(balances.opening),
        closing: amount(balances.closing),
        learner: amount(balances.closingByParty.learner),
        creator: amount(balances.closingByParty.creator),
        sponsor: amount(balances.closingByParty.sponsor),
        reserve: amount(balances.closingByParty.reserve),
        escrow: amount(balances.closingByParty.escrow),
      };
    }),
  );
  console.log(
    `Reconciled ${amount(result.opening)} opening = ${amount(result.closing)} closing. Replay changed no balances.`,
  );
}
