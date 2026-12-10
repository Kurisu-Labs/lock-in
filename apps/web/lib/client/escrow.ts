// biome-ignore lint/style/useNodejsImportProtocol: Browser bundle requires npm buffer polyfill for Solana TransactionInstruction data.
import { Buffer } from "buffer";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import lockInIdl from "../../../../contracts/anchor/lock_in.json";
import { formatUsdcAmount } from "../format";
import type { Cohort } from "../policy";

const TEXT_ENCODER = new TextEncoder();

function seedBytes(label: string): Uint8Array {
  return TEXT_ENCODER.encode(label);
}

function getIdlDiscriminator(instructionName: string): Uint8Array {
  const ix = lockInIdl.instructions.find((entry) => entry.name === instructionName);
  if (!ix) {
    throw new Error(`Instruction "${instructionName}" not found in contracts/anchor/lock_in.json`);
  }
  return Uint8Array.from(ix.discriminator);
}

function deriveFixedRewardAccounts(programId: PublicKey, policy: PublicKey, commitment: PublicKey) {
  return {
    pool: PublicKey.findProgramAddressSync([seedBytes("fixed_reward_pool"), policy.toBytes()], programId)[0],
    receipt: PublicKey.findProgramAddressSync([seedBytes("fixed_reward_receipt"), commitment.toBytes()], programId)[0],
  };
}

export function isV2Cohort(cohort: Cohort): boolean {
  return cohort.policyVersion === "v2" || Boolean(cohort.bonusPool);
}

export function deriveClientPdas(cohort: Cohort, learner: PublicKey) {
  const programId = new PublicKey(cohort.programId);
  const policy = new PublicKey(cohort.cohortAddress);
  const mint = new PublicKey(cohort.testMint);

  const [enrollment] = PublicKey.findProgramAddressSync(
    [seedBytes("enrollment"), policy.toBytes()],
    programId,
  );
  const [permit] = PublicKey.findProgramAddressSync(
    [seedBytes("permit"), policy.toBytes(), learner.toBytes()],
    programId,
  );
  const [commitment] = PublicKey.findProgramAddressSync(
    [seedBytes("commitment"), policy.toBytes(), learner.toBytes()],
    programId,
  );
  const [vault] = PublicKey.findProgramAddressSync(
    [seedBytes("vault"), commitment.toBytes()],
    programId,
  );
  const [bonusPool] = PublicKey.findProgramAddressSync(
    [seedBytes("bonus_pool"), policy.toBytes()],
    programId,
  );
  const bonusVault = getAssociatedTokenAddressSync(
    mint,
    bonusPool,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
  const [bonusClaim] = PublicKey.findProgramAddressSync(
    [seedBytes("bonus_claim"), bonusPool.toBytes(), commitment.toBytes()],
    programId,
  );
  const learnerToken = getAssociatedTokenAddressSync(
    mint,
    learner,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
  const slashDestination = new PublicKey(cohort.slashDestination);
  const slashToken = isV2Cohort(cohort)
    ? bonusVault
    : getAssociatedTokenAddressSync(
        mint,
        slashDestination,
        false,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      );

  return {
    programId,
    policy,
    mint,
    enrollment,
    permit,
    commitment,
    vault,
    bonusPool,
    bonusVault,
    bonusClaim,
    learnerToken,
    slashDestination,
    slashToken,
  };
}

export function getClientRpcUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() || "https://api.devnet.solana.com"
  );
}

export function createClientConnection(): Connection {
  return new Connection(getClientRpcUrl(), "confirmed");
}

export async function buildOpenCommitmentTransaction(
  connection: Connection,
  cohort: Cohort,
  learnerAddress: string,
): Promise<Transaction> {
  const learner = new PublicKey(learnerAddress);
  const pdas = deriveClientPdas(cohort, learner);
  const total = BigInt(cohort.openingPreview.principal) + BigInt(cohort.hybrid?.price ?? "0");

  const balanceRes = await connection
    .getTokenAccountBalance(pdas.learnerToken, "confirmed")
    .catch(() => null);
  const available = balanceRes ? BigInt(balanceRes.value.amount) : BigInt(0);
  if (available < total) {
    const needed = formatUsdcAmount(total.toString(), cohort.decimals);
    throw new Error(
      `Your Devnet wallet needs at least ${needed} Test USDC before locking this deposit.`,
    );
  }

  const schedule = cohort.selfPaced ? deriveSelfPacedSchedule(pdas.programId, pdas.policy) : null;
  const hybrid = cohort.hybrid ? deriveHybridClientAccounts(pdas.programId, pdas.policy, pdas.commitment) : null;
  const reward = cohort.openCourse
    ? deriveFixedRewardAccounts(pdas.programId, pdas.policy, pdas.commitment)
    : null;
  if ((schedule && hybrid) || (reward && !schedule)) throw new Error("Invalid class policy.");
  const modeAccounts = reward && schedule
    ? [
        { pubkey: schedule, isSigner: false, isWritable: false },
        { pubkey: pdas.bonusPool, isSigner: false, isWritable: false },
        { pubkey: pdas.bonusVault, isSigner: false, isWritable: false },
        { pubkey: reward.pool, isSigner: false, isWritable: true },
        { pubkey: reward.receipt, isSigner: false, isWritable: true },
      ]
    : hybrid
    ? [
        { pubkey: hybrid.offer, isSigner: false, isWritable: false },
        { pubkey: hybrid.purchaseVault, isSigner: false, isWritable: true },
        { pubkey: hybrid.receipt, isSigner: false, isWritable: true },
      ]
    : schedule ? [{ pubkey: schedule, isSigner: false, isWritable: false }] : [];
  let instructionName = isV2Cohort(cohort) ? "open_commitment_v2" : "open_commitment";
  if (schedule) instructionName = "open_self_paced_commitment_v2";
  if (hybrid) instructionName = "open_hybrid_commitment_v2";
  if (reward) instructionName = "open_course_commitment_v2";

  const instruction = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: learner, isSigner: true, isWritable: true },
      { pubkey: pdas.policy, isSigner: false, isWritable: false },
      { pubkey: pdas.enrollment, isSigner: false, isWritable: true },
      ...(reward ? [] : [{ pubkey: pdas.permit, isSigner: false, isWritable: false }]),
      { pubkey: pdas.mint, isSigner: false, isWritable: false },
      { pubkey: pdas.learnerToken, isSigner: false, isWritable: true },
      { pubkey: pdas.commitment, isSigner: false, isWritable: true },
      { pubkey: pdas.vault, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ...modeAccounts,
    ],
    data: Buffer.from(getIdlDiscriminator(instructionName)),
  });

  return new Transaction().add(instruction);
}

function deriveSelfPacedSchedule(programId: PublicKey, policy: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([seedBytes("self_paced_schedule"), policy.toBytes()], programId)[0];
}

export function buildExtendSelfPacedTransaction(cohort: Cohort, learnerAddress: string): Transaction {
  if (!cohort.selfPaced) throw new Error("This class does not use a self-paced schedule.");

  const learner = new PublicKey(learnerAddress);
  const programId = new PublicKey(cohort.programId);
  const policy = new PublicKey(cohort.cohortAddress);
  const schedule = deriveSelfPacedSchedule(programId, policy);
  const [commitment] = PublicKey.findProgramAddressSync(
    [seedBytes("commitment"), policy.toBytes(), learner.toBytes()],
    programId,
  );
  const [extension] = PublicKey.findProgramAddressSync(
    [seedBytes("commitment_extension"), commitment.toBytes()],
    programId,
  );
  return new Transaction().add(new TransactionInstruction({
    programId,
    keys: [
      { pubkey: learner, isSigner: true, isWritable: true },
      { pubkey: policy, isSigner: false, isWritable: false },
      { pubkey: schedule, isSigner: false, isWritable: false },
      { pubkey: commitment, isSigner: false, isWritable: true },
      { pubkey: extension, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(getIdlDiscriminator("extend_self_paced_commitment_v2")),
  }));
}

export function buildRequestWithdrawalTransaction(
  cohort: Cohort,
  learnerAddress: string,
): Transaction {
  const learner = new PublicKey(learnerAddress);
  const pdas = deriveClientPdas(cohort, learner);

  const instruction = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: learner, isSigner: true, isWritable: false },
      { pubkey: pdas.policy, isSigner: false, isWritable: false },
      { pubkey: pdas.commitment, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(
      getIdlDiscriminator(isV2Cohort(cohort) ? "request_withdrawal_v2" : "request_withdrawal"),
    ),
  });

  return new Transaction().add(instruction);
}

export function buildAppealTransaction(cohort: Cohort, learnerAddress: string): Transaction {
  const learner = new PublicKey(learnerAddress);
  const pdas = deriveClientPdas(cohort, learner);

  const instruction = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: learner, isSigner: true, isWritable: false },
      { pubkey: pdas.policy, isSigner: false, isWritable: false },
      { pubkey: pdas.commitment, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(getIdlDiscriminator(isV2Cohort(cohort) ? "appeal_v2" : "appeal")),
  });

  return new Transaction().add(instruction);
}

export function buildFinalizeUnappealedFailTransaction(
  cohort: Cohort,
  learnerAddress: string,
): Transaction {
  const learner = new PublicKey(learnerAddress);
  const pdas = deriveClientPdas(cohort, learner);

  const instruction = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: pdas.policy, isSigner: false, isWritable: false },
      { pubkey: pdas.commitment, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(
      getIdlDiscriminator(
        isV2Cohort(cohort) ? "finalize_unappealed_fail_v2" : "finalize_unappealed_fail",
      ),
    ),
  });

  return new Transaction().add(instruction);
}

export function buildCancelTimedOutTransaction(
  cohort: Cohort,
  learnerAddress: string,
): Transaction {
  const learner = new PublicKey(learnerAddress);
  const pdas = deriveClientPdas(cohort, learner);

  const instruction = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: pdas.policy, isSigner: false, isWritable: false },
      { pubkey: pdas.commitment, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(
      getIdlDiscriminator(isV2Cohort(cohort) ? "cancel_timed_out_v2" : "cancel_timed_out"),
    ),
  });

  return new Transaction().add(instruction);
}

function deriveHybridClientAccounts(programId: PublicKey, policy: PublicKey, commitment: PublicKey) {
  const derive = (seed: string, parent: PublicKey) =>
    PublicKey.findProgramAddressSync([seedBytes(seed), parent.toBytes()], programId)[0];
  const offer = derive("hybrid_offer", policy);
  return {
    offer,
    purchaseVault: derive("hybrid_purchase_vault", offer),
    cashbackVault: derive("hybrid_cashback_vault", offer),
    receipt: derive("hybrid_receipt", commitment),
  };
}

export function buildHybridPaymentSettlementTransaction(
  cohort: Pick<Cohort, "programId" | "testMint" | "cohortAddress"> & {
    hybrid?: Pick<NonNullable<Cohort["hybrid"]>, "creator" | "sponsor">;
  },
  learnerAddress: string,
  payerAddress: string,
  ensureLearnerToken = true,
): Transaction {
  if (!cohort.hybrid) throw new Error("This class does not use a Hybrid payment.");
  const programId = new PublicKey(cohort.programId);
  const policy = new PublicKey(cohort.cohortAddress);
  const mint = new PublicKey(cohort.testMint);
  const learner = new PublicKey(learnerAddress);
  const payer = new PublicKey(payerAddress);
  const creator = new PublicKey(cohort.hybrid.creator);
  const sponsor = new PublicKey(cohort.hybrid.sponsor);
  const commitment = PublicKey.findProgramAddressSync(
    [seedBytes("commitment"), policy.toBytes(), learner.toBytes()],
    programId,
  )[0];
  const hybrid = deriveHybridClientAccounts(programId, policy, commitment);
  const learnerToken = getAssociatedTokenAddressSync(mint, learner);
  const creatorToken = getAssociatedTokenAddressSync(mint, creator, true);
  const sponsorToken = getAssociatedTokenAddressSync(mint, sponsor, true);
  const destinations = new Map([
    [creatorToken.toBase58(), { owner: creator, ata: creatorToken }],
    [sponsorToken.toBase58(), { owner: sponsor, ata: sponsorToken }],
  ]);
  if (ensureLearnerToken) {
    destinations.set(learnerToken.toBase58(), { owner: learner, ata: learnerToken });
  } else {
    destinations.delete(learnerToken.toBase58());
  }
  const tx = new Transaction();
  for (const { owner, ata } of destinations.values()) {
    tx.add(createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint));
  }
  return tx.add(
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: policy, isSigner: false, isWritable: false },
        { pubkey: commitment, isSigner: false, isWritable: false },
        { pubkey: hybrid.offer, isSigner: false, isWritable: false },
        { pubkey: hybrid.receipt, isSigner: false, isWritable: true },
        { pubkey: mint, isSigner: false, isWritable: false },
        { pubkey: hybrid.purchaseVault, isSigner: false, isWritable: true },
        { pubkey: hybrid.cashbackVault, isSigner: false, isWritable: true },
        { pubkey: learner, isSigner: false, isWritable: false },
        { pubkey: learnerToken, isSigner: false, isWritable: true },
        { pubkey: creatorToken, isSigner: false, isWritable: true },
        { pubkey: sponsorToken, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(getIdlDiscriminator("settle_hybrid_payment_v2")),
    }),
  );
}

export function buildSettleCommitmentTransaction(
  cohort: Cohort,
  learnerAddress: string,
  slashAmount: bigint,
  payerAddress: string = learnerAddress,
): Transaction {
  const learner = new PublicKey(learnerAddress);
  const payer = new PublicKey(payerAddress);
  const pdas = deriveClientPdas(cohort, learner);
  const tx = new Transaction();

  // Always create canonical destination ATAs idempotently so manual claims recover even if closed.
  tx.add(
    createAssociatedTokenAccountIdempotentInstruction(
      payer,
      pdas.learnerToken,
      learner,
      pdas.mint,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    ),
  );

  if (isV2Cohort(cohort)) {
    tx.add(
      new TransactionInstruction({
        programId: pdas.programId,
        keys: [
          { pubkey: pdas.policy, isSigner: false, isWritable: false },
          { pubkey: pdas.commitment, isSigner: false, isWritable: true },
          { pubkey: learner, isSigner: false, isWritable: false },
          { pubkey: pdas.mint, isSigner: false, isWritable: false },
          { pubkey: pdas.learnerToken, isSigner: false, isWritable: true },
          { pubkey: pdas.vault, isSigner: false, isWritable: true },
          { pubkey: pdas.bonusPool, isSigner: false, isWritable: true },
          { pubkey: pdas.bonusVault, isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data: Buffer.from(getIdlDiscriminator("settle_commitment_v2")),
      }),
    );
    if (cohort.hybrid) {
      tx.add(...buildHybridPaymentSettlementTransaction(cohort, learnerAddress, payerAddress, false).instructions);
    }
    if (cohort.openCourse) {
      tx.add(...buildFixedRewardSettlementTransaction(cohort, learnerAddress, payerAddress, false).instructions);
    }
    return tx;
  }

  const includeSlash = slashAmount > BigInt(0);
  if (includeSlash) {
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        payer,
        pdas.slashToken,
        pdas.slashDestination,
        pdas.mint,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      ),
    );
  }

  tx.add(
    new TransactionInstruction({
      programId: pdas.programId,
      keys: [
        { pubkey: pdas.policy, isSigner: false, isWritable: false },
        { pubkey: pdas.commitment, isSigner: false, isWritable: true },
        { pubkey: learner, isSigner: false, isWritable: false },
        { pubkey: pdas.mint, isSigner: false, isWritable: false },
        { pubkey: pdas.learnerToken, isSigner: false, isWritable: true },
        { pubkey: pdas.vault, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        includeSlash
          ? { pubkey: pdas.slashToken, isSigner: false, isWritable: true }
          : { pubkey: pdas.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(getIdlDiscriminator("settle_commitment")),
    }),
  );

  return tx;
}

export function buildFixedRewardSettlementTransaction(
  cohort: Pick<Cohort, "programId" | "cohortAddress" | "testMint">,
  learnerAddress: string,
  payerAddress: string,
  ensureLearnerToken = true,
): Transaction {
  const programId = new PublicKey(cohort.programId);
  const policy = new PublicKey(cohort.cohortAddress);
  const mint = new PublicKey(cohort.testMint);
  const learner = new PublicKey(learnerAddress);
  const payer = new PublicKey(payerAddress);
  const [commitment] = PublicKey.findProgramAddressSync(
    [seedBytes("commitment"), policy.toBytes(), learner.toBytes()],
    programId,
  );
  const [bonusPool] = PublicKey.findProgramAddressSync(
    [seedBytes("bonus_pool"), policy.toBytes()],
    programId,
  );
  const bonusVault = getAssociatedTokenAddressSync(mint, bonusPool, true);
  const learnerToken = getAssociatedTokenAddressSync(mint, learner);
  const reward = deriveFixedRewardAccounts(programId, policy, commitment);
  const tx = new Transaction();
  if (ensureLearnerToken) {
    tx.add(createAssociatedTokenAccountIdempotentInstruction(payer, learnerToken, learner, mint));
  }
  return tx.add(new TransactionInstruction({
    programId,
    keys: [
      { pubkey: policy, isSigner: false, isWritable: false },
      { pubkey: commitment, isSigner: false, isWritable: false },
      { pubkey: bonusPool, isSigner: false, isWritable: false },
      { pubkey: bonusVault, isSigner: false, isWritable: true },
      { pubkey: reward.pool, isSigner: false, isWritable: true },
      { pubkey: reward.receipt, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: learner, isSigner: false, isWritable: false },
      { pubkey: learnerToken, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(getIdlDiscriminator("settle_fixed_reward_v2")),
  }));
}

export function buildFinalizeBonusPoolTransaction(
  cohort: Cohort,
  learnerAddress: string,
): Transaction {
  if (!isV2Cohort(cohort)) {
    throw new Error("Bonus pool finalization is only available for v2 cohorts.");
  }
  const learner = new PublicKey(learnerAddress);
  const pdas = deriveClientPdas(cohort, learner);
  return new Transaction().add(
    new TransactionInstruction({
      programId: pdas.programId,
      keys: [
        { pubkey: pdas.policy, isSigner: false, isWritable: false },
        { pubkey: pdas.enrollment, isSigner: false, isWritable: false },
        { pubkey: pdas.bonusPool, isSigner: false, isWritable: true },
      ],
      data: Buffer.from(getIdlDiscriminator("finalize_bonus_pool_v2")),
    }),
  );
}

export function buildClaimBonusTransaction(
  cohort: Cohort,
  learnerAddress: string,
  payerAddress: string = learnerAddress,
): Transaction {
  if (!isV2Cohort(cohort)) {
    throw new Error("Bonus claims are only available for v2 cohorts.");
  }
  const learner = new PublicKey(learnerAddress);
  const payer = new PublicKey(payerAddress);
  const pdas = deriveClientPdas(cohort, learner);
  const tx = new Transaction();

  tx.add(
    createAssociatedTokenAccountIdempotentInstruction(
      payer,
      pdas.learnerToken,
      learner,
      pdas.mint,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    ),
  );
  tx.add(
    new TransactionInstruction({
      programId: pdas.programId,
      keys: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: pdas.policy, isSigner: false, isWritable: false },
        { pubkey: pdas.commitment, isSigner: false, isWritable: false },
        { pubkey: learner, isSigner: false, isWritable: false },
        { pubkey: pdas.mint, isSigner: false, isWritable: false },
        { pubkey: pdas.learnerToken, isSigner: false, isWritable: true },
        { pubkey: pdas.bonusPool, isSigner: false, isWritable: true },
        { pubkey: pdas.bonusVault, isSigner: false, isWritable: true },
        { pubkey: pdas.bonusClaim, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.from(getIdlDiscriminator("claim_bonus_v2")),
    }),
  );

  return tx;
}
