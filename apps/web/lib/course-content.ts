export interface CourseModule {
  id: string;
  number: string;
  title: string;
  duration: string;
  summary: string;
  checkpoints: readonly string[];
  codeExample: string;
}

export interface QuizQuestion {
  questionId: string;
  prompt: string;
  options: readonly { optionId: string; label: string }[];
  correctOptionId: string;
  explanation: string;
}

export interface RubricCriterion {
  area: string;
  requirement: string;
}

export const COURSE_MODULES: readonly CourseModule[] = [
  {
    id: "account-model",
    number: "01",
    title: "Solana account model",
    duration: "25 min",
    summary:
      "Every piece of state on Solana lives in an account with lamports, data bytes, an owner program, and an executable flag.",
    checkpoints: [
      "Identify which program owns a data account vs. who signs a transaction.",
      "Check rent exemption and why closing an account returns lamports.",
      "Read an account's raw metadata on Solana Devnet Explorer.",
    ],
    codeExample: `const info = await connection.getAccountInfo(accountPubkey);
// Only info.owner can debit lamports or mutate info.data`,
  },
  {
    id: "pda-derivation",
    number: "02",
    title: "PDAs and deterministic vaults",
    duration: "30 min",
    summary:
      "Program Derived Addresses let a program hold escrow vaults and enforce one commitment per wallet without a private key.",
    checkpoints: [
      "Derive a PDA from static prefix bytes, cohort address, and learner wallet.",
      "Verify why canonical bump seeds prevent duplicate account addresses.",
      "Inspect how an escrow token account binds to a single mint.",
    ],
    codeExample: `const [commitmentPda, bump] = PublicKey.findProgramAddressSync(
  [Buffer.from("commitment"), cohort.toBuffer(), learner.toBuffer()],
  programId,
);`,
  },
  {
    id: "trace-transaction",
    number: "03",
    title: "Tracing a Devnet transaction",
    duration: "30 min",
    summary:
      "Verify token movements, instruction logs, and signer checks directly from a confirmed Devnet transaction signature.",
    checkpoints: [
      "Compare preTokenBalances and postTokenBalances for a single SPL transfer.",
      "Distinguish instruction accounts, writable flags, and program logs.",
      "Confirm finalization status before trusting an on-chain state change.",
    ],
    codeExample: `const tx = await connection.getTransaction(signature, {
  commitment: "finalized",
  maxSupportedTransactionVersion: 0,
});`,
  },
  {
    id: "artifact-task",
    number: "04",
    title: "Account lookup artifact",
    duration: "35 min",
    summary:
      "Publish one short HTTPS artifact (a pinned GitHub commit or public note) demonstrating a Devnet account lookup and token balance trace.",
    checkpoints: [
      "Include the Devnet account address, owner program ID, and lamport balance.",
      "Show pre and post token balances from one confirmed Devnet transaction.",
      "Use a pinned HTTPS URL so reviewers see the exact version submitted before cutoff.",
    ],
    codeExample: `// Artifact checklist
// 1. Account address + owner program ID
// 2. Confirmed Devnet signature + token balance diff`,
  },
] as const;

export const PRACTICE_QUESTIONS: readonly QuizQuestion[] = [
  {
    questionId: "practice-owner",
    prompt: "Which account is permitted to modify the data bytes of a Solana account?",
    options: [
      { optionId: "owner-program", label: "Only the program listed in the account's owner field" },
      { optionId: "fee-payer", label: "Any transaction fee payer that signs the instruction" },
      { optionId: "wallet-holder", label: "Whoever holds the private key for the system program" },
    ],
    correctOptionId: "owner-program",
    explanation:
      "The Solana runtime restricts data writes and lamport debits to the account's owner program.",
  },
  {
    questionId: "practice-pda",
    prompt: "Why does Lock-In derive a Commitment account as a PDA from [cohort, learner]?",
    options: [
      { optionId: "deterministic", label: "It guarantees one deterministic address per wallet per cohort" },
      { optionId: "lower-fees", label: "PDAs skip transaction signature verification" },
      { optionId: "hidden-state", label: "PDA data is encrypted off-chain on Solana" },
    ],
    correctOptionId: "deterministic",
    explanation:
      "A deterministic PDA prevents duplicate commitments for the same cohort and wallet pair.",
  },
  {
    questionId: "practice-cutoff",
    prompt: "A submission arrives at the exact second of cutoffAt. How is it evaluated?",
    options: [
      { optionId: "late", label: "Late, because valid actions before cutoff require strictly less than (<)" },
      { optionId: "accepted", label: "Accepted, because cutoff is inclusive" },
      { optionId: "retake", label: "Automatically converted into a free grace pass" },
    ],
    correctOptionId: "late",
    explanation:
      "All pre-deadline actions use strictly less than (<), while timeout and finalization use >=.",
  },
] as const;

export const GRADED_QUESTIONS: readonly QuizQuestion[] = [
  {
    questionId: "account-owner",
    prompt: "In a Solana account lookup, which field identifies the program authorized to mutate account data?",
    options: [
      { optionId: "program-id", label: "The owner field containing the owning program ID" },
      { optionId: "wallet-address", label: "The transaction fee payer wallet address" },
      { optionId: "recent-blockhash", label: "The recent blockhash attached to the message" },
    ],
    correctOptionId: "program-id",
    explanation: "The owner field stores the program ID with write authority over the account.",
  },
  {
    questionId: "token-balance-check",
    prompt: "Where do you verify the exact SPL token transfer amount in a confirmed transaction?",
    options: [
      { optionId: "token-balances", label: "Comparing preTokenBalances and postTokenBalances on the mint" },
      { optionId: "memo-text", label: "Reading the UI preview shown before signing" },
      { optionId: "slot-number", label: "Checking the validator slot number" },
    ],
    correctOptionId: "token-balances",
    explanation: "Finalized pre/post token balances record the actual on-chain movement.",
  },
  {
    questionId: "escrow-recovery",
    prompt: "What happens if the automatic settlement relayer is offline when your commitment reaches FINAL?",
    options: [
      { optionId: "manual-claim", label: "You can submit settleCommitment directly from your wallet" },
      { optionId: "slashed", label: "Your stake is automatically slashed after 24 hours" },
      { optionId: "frozen", label: "Funds stay locked until enrollment reopens" },
    ],
    correctOptionId: "manual-claim",
    explanation: "Manual claim calls the exact same permissionless settleCommitment instruction.",
  },
] as const;

export const RUBRIC_CRITERIA: readonly RubricCriterion[] = [
  {
    area: "Graded quiz",
    requirement: "Answer all 3 questions accurately before cutoffAt (UTC seconds precision).",
  },
  {
    area: "HTTPS artifact",
    requirement:
      "Provide one https:// link showing a Devnet account lookup (address + owner program) and a confirmed token balance trace.",
  },
  {
    area: "AI assistance",
    requirement:
      "AI tools are permitted for preparing your artifact. All submissions are graded against the same criteria.",
  },
  {
    area: "Retakes & grace",
    requirement:
      "Up to 1 retake before cutoff if attempt 1 misses the rubric. Zero grace passes in this pilot.",
  },
] as const;
