import type { components } from "../generated/phase-a";

if (typeof window !== "undefined") {
  throw new Error("Course labs are served through the server.");
}

export const SOLANA_TRANSACTION_LAB_TITLE = "Solana Transaction Lab";

export const SOLANA_TRANSACTION_LAB: components["schemas"]["CourseLabResponse"] =
  {
    courseId: "8f4b2b10-5c73-4f16-9d42-3a8e1b02c102",
    slug: "solana-transaction-lab",
    labVersion: "b1-tx-lab-v1",
    summaryNote:
      "Open Devnet Explorer and follow the settlement trail. Complete the three read-only exercises using confirmed Lock-In Devnet transactions.",
    exercises: [
      {
        id: "lab-ex-01-instruction-accounts",
        number: "01",
        title: "Decode instruction accounts and signer flags",
        duration: "15 min",
        objective:
          "Inspect a confirmed Devnet transaction and prove which account signed the instruction versus which accounts were marked writable.",
        steps: [
          "Pick your confirmed Solana Foundations PASS or lock transaction signature on Devnet.",
          "Fetch the parsed versioned transaction with commitment set to finalized.",
          "Locate the Lock-In program instruction index and list its signer and writable account keys in order.",
        ],
        commandSnippet: `const tx = await connection.getTransaction(signature, {
  commitment: "finalized",
  maxSupportedTransactionVersion: 0,
});
const message = tx?.transaction.message;
const keys = message?.getAccountKeys();
console.log(keys?.staticAccountKeys.map((k, i) => ({
  index: i,
  pubkey: k.toBase58(),
  isSigner: message?.isAccountSigner(i),
  isWritable: message?.isAccountWritable(i),
})));`,
        verificationChecklist: [
          "Confirmed the exact signer pubkey matches the expected learner or verifier authority.",
          "Verified the commitment PDA is writable while read-only sysvars and program IDs are not.",
          "Confirmed transaction meta.err is null at finalized commitment.",
        ],
      },
      {
        id: "lab-ex-02-pda-owner",
        number: "02",
        title: "Verify canonical PDA seeds and program ownership",
        duration: "15 min",
        objective:
          "Re-derive a Lock-In Commitment PDA locally and confirm on-chain that the account is owned by the Lock-In program rather than a spoofed account.",
        steps: [
          "Pass the approved cohort policy pubkey and your learner wallet pubkey into PublicKey.findProgramAddressSync.",
          "Compare the derived address against the commitment address shown on your completion proof.",
          "Fetch getAccountInfo for the derived address and assert info.owner equals the Lock-In program ID.",
        ],
        commandSnippet: `const [expectedPda, bump] = PublicKey.findProgramAddressSync(
  [Buffer.from("commitment"), cohortPolicy.toBuffer(), learnerWallet.toBuffer()],
  lockInProgramId,
);
const accountInfo = await connection.getAccountInfo(expectedPda, "finalized");
if (!accountInfo?.owner.equals(lockInProgramId)) {
  throw new Error("Commitment account owner mismatch");
}`,
        verificationChecklist: [
          "Derived PDA matches the on-chain commitment address byte for byte.",
          "Confirmed accountInfo.owner equals the expected Devnet Lock-In program ID.",
          "Recorded the canonical bump byte returned by findProgramAddressSync.",
        ],
      },
      {
        id: "lab-ex-03-token-diff",
        number: "03",
        title: "Reconcile SPL token pre and post balances",
        duration: "15 min",
        objective:
          "Compute the exact atomic Test USDC delta from preTokenBalances and postTokenBalances without trusting UI labels.",
        steps: [
          "Filter tx.meta.preTokenBalances and tx.meta.postTokenBalances by the Test USDC mint address.",
          "Subtract each account's pre uiTokenAmount.amount (as BigInt) from its post amount.",
          "Verify conservation: every negative vault delta equals the sum of positive learner refund, slash, or bonus deltas.",
        ],
        commandSnippet: `const pre = new Map(
  (tx?.meta?.preTokenBalances ?? [])
    .filter((b) => b.mint === testUsdcMint)
    .map((b) => [b.accountIndex, BigInt(b.uiTokenAmount.amount)]),
);
for (const post of tx?.meta?.postTokenBalances ?? []) {
  if (post.mint !== testUsdcMint) continue;
  const before = pre.get(post.accountIndex) ?? 0n;
  const delta = BigInt(post.uiTokenAmount.amount) - before;
  console.log({ accountIndex: post.accountIndex, owner: post.owner, delta: delta.toString() });
}`,
        verificationChecklist: [
          "Used BigInt atomic units (6 decimals) instead of floating-point subtraction.",
          "Verified the sum of all mint deltas across accounts in the transaction equals 0n.",
          "Matched the learner token account owner against the commitment wallet.",
        ],
      },
    ],
  };
