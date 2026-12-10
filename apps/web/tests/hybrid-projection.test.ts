import assert from "node:assert/strict";
import test from "node:test";
import { getMyCommitmentProjection } from "../lib/server/commitment-service";
import { toRfc3339Seconds } from "../lib/server/crypto";
import {
  FakeChainClient,
  MemoryPrivateLearningReader,
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestV2CohortAndConfig,
  createTestWallet,
} from "./helpers";

test("hybrid payment projects independently of settled stake and requires a receipt", async (t) => {
  const { cohort, config } = createTestV2CohortAndConfig();
  const { address: wallet } = createTestWallet();
  const active = createActiveCommitment(cohort, wallet);
  const stakeSettledAt = active.cutoffAt + 60;
  const learning = new MemoryPrivateLearningReader();
  const chain = new FakeChainClient(cohort, stakeSettledAt);
  chain.commitments.set(wallet, {
    ...active,
    state: "SETTLED",
    outcome: "PASS",
    finalizedAt: active.cutoffAt,
    settledAt: stakeSettledAt,
    funds: { refund: active.principal, slash: BigInt(0) },
  });

  const project = async () => {
    const result = await getMyCommitmentProjection(chain, learning, wallet, config);
    assert(result.ok);
    assertMatchesOpenApiSchema("MyCommitment", result.data);
    assert(result.data.commitment);
    return result.data.commitment;
  };

  const fixed = await project();
  assert.equal(Object.hasOwn(fixed, "payment"), false);
  assert.equal(fixed.settledAt, toRfc3339Seconds(stakeSettledAt));

  cohort.hybrid = {
    price: BigInt(15_000_000),
    cashback: BigInt(5_000_000),
    creator: cohort.operator,
    sponsor: createTestWallet().address,
  };
  assert.equal((await getMyCommitmentProjection(chain, learning, wallet, config)).status, 503);

  let receipt: { settledAt: number | null } | null = null;
  const readReceipt = t.mock.fn(async (_address: string) => receipt);
  Object.assign(chain, { getHybridReceipt: readReceipt });
  assert.equal((await getMyCommitmentProjection(chain, learning, wallet, config)).status, 503);

  receipt = { settledAt: null };
  assert.deepEqual(await project(), { ...fixed, payment: { settledAt: null } });
  assert.equal(readReceipt.mock.calls[0]?.arguments[0], active.address);

  const paymentSettledAt = stakeSettledAt + 60;
  receipt = { settledAt: paymentSettledAt };
  assert.deepEqual(await project(), {
    ...fixed,
    payment: { settledAt: toRfc3339Seconds(paymentSettledAt) },
  });
});
