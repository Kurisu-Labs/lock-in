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
  const learnerToken = getAssociatedTokenAddressSync(
    mint,
    learner,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
  const slashDestination = new PublicKey(cohort.slashDestination);
  const slashToken = getAssociatedTokenAddressSync(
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
  const principal = BigInt(cohort.openingPreview.principal);

  const balanceRes = await connection
    .getTokenAccountBalance(pdas.learnerToken, "confirmed")
    .catch(() => null);
  const available = balanceRes ? BigInt(balanceRes.value.amount) : BigInt(0);
  if (available < principal) {
    const needed = formatUsdcAmount(cohort.openingPreview.principal, cohort.decimals);
    throw new Error(
      `Your Devnet wallet needs at least ${needed} Test USDC before locking this deposit.`,
    );
  }

  const instruction = new TransactionInstruction({
    programId: pdas.programId,
    keys: [
      { pubkey: learner, isSigner: true, isWritable: true },
      { pubkey: pdas.policy, isSigner: false, isWritable: false },
      { pubkey: pdas.enrollment, isSigner: false, isWritable: true },
      { pubkey: pdas.permit, isSigner: false, isWritable: false },
      { pubkey: pdas.mint, isSigner: false, isWritable: false },
      { pubkey: pdas.learnerToken, isSigner: false, isWritable: true },
      { pubkey: pdas.commitment, isSigner: false, isWritable: true },
      { pubkey: pdas.vault, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(getIdlDiscriminator("open_commitment")),
  });

  return new Transaction().add(instruction);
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
    data: Buffer.from(getIdlDiscriminator("request_withdrawal")),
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
    data: Buffer.from(getIdlDiscriminator("appeal")),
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
    data: Buffer.from(getIdlDiscriminator("finalize_unappealed_fail")),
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
    data: Buffer.from(getIdlDiscriminator("cancel_timed_out")),
  });

  return new Transaction().add(instruction);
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
