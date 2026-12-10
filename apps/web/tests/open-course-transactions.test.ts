import assert from "node:assert/strict";
import test from "node:test";
import { Connection, SystemProgram } from "@solana/web3.js";
import idl from "../../../contracts/anchor/lock_in.json";
import {
  buildFixedRewardSettlementTransaction,
  buildOpenCommitmentTransaction,
  buildSettleCommitmentTransaction,
  deriveClientPdas,
} from "../lib/client/escrow";
import { COURSE_DATA_V2, getEnrollmentWindow } from "../lib/policy";
import { createTestWallet } from "./helpers";

test("open-course checkout skips permits and settles the reserved reward after the deposit", async (t) => {
  const wallet = createTestWallet();
  const cohort = {
    ...COURSE_DATA_V2.cohort,
    selfPaced: { courseDurationSeconds: 3600, extensionSeconds: 600 },
    openCourse: { bonus: "2000000", canReserveBonus: true },
  };
  assert.equal(getEnrollmentWindow(cohort, Date.parse("2090-01-01")), "open");
  const rpc = new Connection("http://127.0.0.1:8899");
  const pdas = deriveClientPdas(cohort, wallet.publicKey);
  t.mock.method(rpc, "getTokenAccountBalance", async () => ({
    context: { slot: 1 },
    value: { amount: cohort.openingPreview.principal, decimals: 6, uiAmount: null },
  }));
  const checkout = await buildOpenCommitmentTransaction(rpc, cohort, wallet.address);
  assert(!checkout.instructions[0].keys.some((key) => key.pubkey.equals(pdas.permit)));
  const settle = buildSettleCommitmentTransaction(cohort, wallet.address, BigInt(0));
  const recovery = buildFixedRewardSettlementTransaction(cohort, wallet.address, wallet.address);
  assert.deepEqual(settle.instructions[2], recovery.instructions[1]);
  for (const [instruction, name] of [
    [checkout.instructions[0], "open_course_commitment_v2"],
    [settle.instructions[1], "settle_commitment_v2"],
    [settle.instructions[2], "settle_fixed_reward_v2"],
  ] as const) {
    const definition = idl.instructions.find((entry) => entry.name === name);
    assert(definition);
    assert.deepEqual([...instruction.data], definition.discriminator);
    assert.deepEqual(
      instruction.keys.map(({ isWritable, isSigner }) => [isWritable, isSigner]),
      definition.accounts.map((account) => [
        "writable" in account && account.writable === true,
        "signer" in account && account.signer === true,
      ]),
    );
  }
  for (const transaction of [checkout, settle, recovery]) {
    transaction.feePayer = wallet.publicKey;
    transaction.recentBlockhash = SystemProgram.programId.toBase58();
    assert(transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).length <= 1232);
  }
});
