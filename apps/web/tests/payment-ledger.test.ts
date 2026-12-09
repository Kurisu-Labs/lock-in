import assert from "node:assert/strict";
import test from "node:test";
import { PaymentLedger, type PaymentTransfer } from "../scripts/payment-ledger";
import { paymentScenarios } from "../scripts/payment-ledger-scenarios";

const zero = BigInt(0);
const units = (whole: number) => BigInt(whole) * BigInt(1_000_000);

test("synthetic scenarios conserve the course price, stake, and sponsor balance independently", () => {
  assert.deepEqual(
    paymentScenarios.map(({ outcome }) => outcome),
    ["PASS", "PASS", "FAIL", "WITHDRAW", "TIMEOUT"],
  );

  for (const scenario of paymentScenarios) {
    const ledger = new PaymentLedger(scenario.opening);
    ledger.post(scenario.reserve);
    assert.equal(ledger.post(scenario.resolve), "POSTED");
    const result = ledger.reconcile();

    for (const stream of Object.values(result.streams)) {
      assert.equal(stream.opening, stream.closing, scenario.outcome);
      assert.equal(stream.closingByParty.escrow, zero, scenario.outcome);
    }
    assert.equal(result.opening, result.closing, scenario.outcome);
    assert.equal(result.postedBatches, 2);
    if (scenario.offer === "paid + cashback") {
      assert.equal(
        result.streams.coursePrice.closingByParty.creator,
        units(30),
      );
      assert.equal(
        result.streams.sponsorCashback.closingByParty.learner,
        units(5),
      );
      assert.equal(result.streams.stake.closing, zero);
    } else if (scenario.outcome === "PASS") {
      assert.equal(result.streams.coursePrice.closingByParty.creator, units(3));
      assert.equal(result.streams.sponsorCashback.closingByParty.learner, units(1));
      assert.equal(result.streams.stake.closingByParty.learner, units(20));
    } else if (scenario.outcome === "FAIL") {
      assert.equal(result.streams.coursePrice.closingByParty.creator, units(3));
      assert.equal(result.streams.stake.closingByParty.learner, units(10));
      assert.equal(result.streams.stake.closingByParty.reserve, units(10));
      assert.equal(
        result.streams.sponsorCashback.closingByParty.sponsor,
        units(1),
      );
    } else {
      assert.equal(
        result.streams.coursePrice.closingByParty.learner,
        units(3),
      );
      assert.equal(result.streams.stake.closingByParty.learner, units(20));
      assert.equal(
        result.streams.sponsorCashback.closingByParty.sponsor,
        units(1),
      );
    }
    assert.equal(ledger.post(scenario.resolve), "REPLAYED");
    assert.deepEqual(ledger.reconcile(), result);
  }
});

test("a transfer cannot draw from a different funding stream and a failed batch leaves no partial changes", () => {
  const ledger = new PaymentLedger({
    coursePrice: { learner: units(30) },
    stake: { learner: units(2) },
  });
  const before = ledger.reconcile();
  const courseTransfer: PaymentTransfer = {
    stream: "coursePrice",
    from: "learner",
    to: "escrow",
    amount: units(10),
  };
  assert.throws(
    () =>
      ledger.post({
        id: "reserve",
        transfers: [
          courseTransfer,
          { ...courseTransfer, stream: "stake", amount: units(3) },
        ],
      }),
    /INSUFFICIENT_BALANCE/,
  );
  assert.deepEqual(ledger.reconcile(), before);
  assert.equal(
    ledger.post({ id: "reserve", transfers: [courseTransfer] }),
    "POSTED",
  );
  const after = ledger.reconcile();
  assert.equal(after.streams.coursePrice.closingByParty.escrow, units(10));
  assert.equal(after.streams.stake.closingByParty.learner, units(2));
  assert.equal(after.postedBatches, 1);
});

test("retry matches the original transfer batch even after the caller changes its array", () => {
  const ledger = new PaymentLedger({ sponsorCashback: { sponsor: units(5) } });
  const payout: PaymentTransfer = {
    stream: "sponsorCashback",
    from: "sponsor",
    to: "learner",
    amount: units(3),
  };
  const request = { id: "cashback", transfers: [payout] };
  assert.equal(ledger.post(request), "POSTED");
  const after = ledger.reconcile();
  request.transfers[0] = { ...payout, amount: units(1) };
  assert.throws(() => ledger.post(request), /IDEMPOTENCY_CONFLICT/);
  assert.equal(
    ledger.post({ id: request.id, transfers: [payout] }),
    "REPLAYED",
  );
  assert.deepEqual(ledger.reconcile(), after);
  assert.equal(after.streams.sponsorCashback.closingByParty.learner, units(3));
});

test("invalid amounts, self-transfers, and empty batches are rejected", () => {
  assert.throws(
    () => new PaymentLedger({ stake: { learner: BigInt(-1) } }),
    /INVALID_OPENING_BALANCE/,
  );
  const ledger = new PaymentLedger({ stake: { learner: units(2) } });
  const before = ledger.reconcile();
  const transfer: PaymentTransfer = {
    stream: "stake",
    from: "learner",
    to: "escrow",
    amount: units(1),
  };

  for (const invalid of [
    { ...transfer, to: transfer.from },
    { ...transfer, amount: zero },
    { ...transfer, amount: BigInt(-1) },
  ]) {
    assert.throws(
      () => ledger.post({ id: "invalid", transfers: [invalid] }),
      /INVALID_TRANSFER/,
    );
  }
  assert.throws(
    () => ledger.post({ id: "empty", transfers: [] }),
    /INVALID_BATCH/,
  );
  assert.deepEqual(ledger.reconcile(), before);
});
