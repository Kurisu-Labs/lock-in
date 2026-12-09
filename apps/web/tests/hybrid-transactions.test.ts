import assert from "node:assert/strict";
import test from "node:test";
import { Connection, PublicKey, SystemProgram } from "@solana/web3.js";
import idl from "../../../contracts/anchor/lock_in.json";
import {
  buildHybridPaymentSettlementTransaction,
  buildOpenCommitmentTransaction,
  buildSettleCommitmentTransaction,
  deriveClientPdas,
} from "../lib/client/escrow";
import { COURSE_DATA_V2 } from "../lib/policy";
import { createTestWallet } from "./helpers";

test("hybrid builders require both funds before checkout and settle stake before payment", async (t) => {
  const learner = createTestWallet();
  const creator = createTestWallet();
  const sponsor = createTestWallet();
  const cohort = {
    ...COURSE_DATA_V2.cohort,
    hybrid: {
      price: "3000000",
      cashback: "1000000",
      creator: creator.address,
      sponsor: sponsor.address,
    },
  };
  const rpc = new Connection("http://127.0.0.1:8899");
  let balance = "20000000";
  t.mock.method(rpc, "getTokenAccountBalance", async () => ({
    context: { slot: 1 },
    value: { amount: balance, decimals: 6, uiAmount: null, uiAmountString: "" },
  }));
  await assert.rejects(buildOpenCommitmentTransaction(rpc, cohort, learner.address), /23\.00 Test USDC/);
  balance = "23000000";
  const checkout = await buildOpenCommitmentTransaction(rpc, cohort, learner.address);
  const fixed = await buildOpenCommitmentTransaction(rpc, COURSE_DATA_V2.cohort, learner.address);
  const addresses = deriveClientPdas(cohort, learner.publicKey);
  const derive = (seed: string, parent: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from(seed), parent.toBuffer()], addresses.programId)[0];
  const offer = derive("hybrid_offer", addresses.policy);
  const purchase = derive("hybrid_purchase_vault", offer);
  const cashback = derive("hybrid_cashback_vault", offer);
  const receipt = derive("hybrid_receipt", addresses.commitment);
  assert.deepEqual(checkout.instructions[0].keys.slice(0, -3), fixed.instructions[0].keys);
  assert.deepEqual(checkout.instructions[0].keys.slice(-3).map(({ pubkey }) => pubkey), [
    offer, purchase, receipt,
  ]);

  const settlement = buildSettleCommitmentTransaction(cohort, learner.address, BigInt(0));
  const standalone = buildHybridPaymentSettlementTransaction(cohort, learner.address, learner.address);
  assert.deepEqual(settlement.instructions.at(-1), standalone.instructions.at(-1));
  const payment = settlement.instructions.at(-1);
  assert(payment);
  assert.deepEqual(payment.keys.slice(0, 8).map(({ pubkey }) => pubkey), [
    addresses.policy, addresses.commitment, offer, receipt,
    addresses.mint, purchase, cashback, learner.publicKey,
  ]);

  for (const [instruction, name] of [
    [checkout.instructions[0], "open_hybrid_commitment_v2"],
    [settlement.instructions[1], "settle_commitment_v2"],
    [payment, "settle_hybrid_payment_v2"],
  ] as const) {
    const definition = idl.instructions.find((item) => item.name === name);
    assert(definition);
    assert.deepEqual([...instruction.data], definition.discriminator);
    assert.deepEqual(
      instruction.keys.map(({ isSigner, isWritable }) => [isSigner, isWritable]),
      definition.accounts.map((account) => [
        "signer" in account && account.signer === true,
        "writable" in account && account.writable === true,
      ]),
    );
  }

  settlement.feePayer = learner.publicKey;
  settlement.recentBlockhash = SystemProgram.programId.toBase58();
  assert(settlement.serialize({ requireAllSignatures: false, verifySignatures: false }).length <= 1232);
});
