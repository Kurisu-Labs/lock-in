import assert from "node:assert/strict";
import test from "node:test";
import { Connection, PublicKey, SystemProgram } from "@solana/web3.js";
import idl from "../../../contracts/anchor/lock_in.json";
import {
  buildExtendSelfPacedTransaction,
  buildOpenCommitmentTransaction,
} from "../lib/client/escrow";
import { COURSE_DATA, COURSE_DATA_V2 } from "../lib/policy";
import { createTestWallet } from "./helpers";

test("opens self-paced commitments with the schedule PDA and preserves fixed-date builders", async (t) => {
  const learner = createTestWallet().publicKey;
  const connection = new Connection("http://127.0.0.1:8899");
  t.mock.method(connection, "getTokenAccountBalance", async () => ({
    context: { slot: 1 },
    value: {
      amount: "20000000",
      decimals: 6,
      uiAmount: 20,
      uiAmountString: "20",
    },
  }));
  const fixed = COURSE_DATA_V2.cohort;
  const selfPaced = {
    ...fixed,
    selfPaced: { courseDurationSeconds: 1200, extensionSeconds: 600 },
  };
  const policy = new PublicKey(selfPaced.cohortAddress);
  const programId = new PublicKey(selfPaced.programId);
  const schedule = PublicKey.findProgramAddressSync(
    [Buffer.from("self_paced_schedule"), policy.toBuffer()],
    programId,
  )[0];

  const open = (
    await buildOpenCommitmentTransaction(
      connection,
      selfPaced,
      learner.toBase58(),
    )
  ).instructions[0];
  const openV2 = (
    await buildOpenCommitmentTransaction(connection, fixed, learner.toBase58())
  ).instructions[0];
  const legacyCohort = {
    ...COURSE_DATA.cohort,
    slashDestination: createTestWallet().address,
  };
  const legacy = (
    await buildOpenCommitmentTransaction(
      connection,
      legacyCohort,
      learner.toBase58(),
    )
  ).instructions[0];

  for (const [instruction, name] of [
    [open, "open_self_paced_commitment_v2"],
    [openV2, "open_commitment_v2"],
    [legacy, "open_commitment"],
  ] as const) {
    const definition = idl.instructions.find((entry) => entry.name === name);
    assert(definition);
    assert.deepEqual([...instruction.data], definition.discriminator);
  }
  assert.deepEqual(open.keys.slice(0, -1), openV2.keys);
  assert.deepEqual(open.keys.at(-1), {
    pubkey: schedule,
    isSigner: false,
    isWritable: false,
  });

  const extend = buildExtendSelfPacedTransaction(selfPaced, learner.toBase58())
    .instructions[0];
  const commitment = open.keys[6].pubkey;
  const extension = PublicKey.findProgramAddressSync(
    [Buffer.from("commitment_extension"), commitment.toBuffer()],
    programId,
  )[0];
  assert.deepEqual(
    extend.keys.map(({ pubkey }) => pubkey),
    [learner, policy, schedule, commitment, extension, SystemProgram.programId],
  );
  assert.deepEqual(
    extend.keys.map(({ isSigner, isWritable }) => [isSigner, isWritable]),
    [
      [true, true],
      [false, false],
      [false, false],
      [false, true],
      [false, true],
      [false, false],
    ],
  );
  const definition = idl.instructions.find(
    (entry) => entry.name === "extend_self_paced_commitment_v2",
  );
  assert(definition);
  assert.deepEqual([...extend.data], definition.discriminator);
  assert.throws(
    () => buildExtendSelfPacedTransaction(fixed, learner.toBase58()),
    /self-paced/i,
  );
});
