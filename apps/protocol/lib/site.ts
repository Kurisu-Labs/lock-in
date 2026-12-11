// Every external fact on the Protocol site comes from this file, with its source.

export const REPO_URL = "https://github.com/Kurisu-Labs/lock-in";
export const LEARN_URL = "https://learn-lock-in.vercel.app/courses";
export const PROGRAM_ID = "Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM";

export function repoDoc(path: string): string {
  return `${REPO_URL}/blob/main/${path}`;
}

export function explorerAddress(address: string): string {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export interface EvidenceRun {
  id: string;
  date: string;
  dateLabel: string;
  title: string;
  /** One line for cards; the full `proved` text goes in an info tip. */
  summary: string;
  proved: string;
  account: { label: string; address: string };
  doc: string;
}

// Internal Devnet runs recorded in the repository docs. Amounts are Test USDC.
export const EVIDENCE: readonly EvidenceRun[] = [
  {
    id: "batch5",
    date: "2026-12-09",
    dateLabel: "Dec 9, 2026",
    title: "Pass, fail, and a shared bonus pool",
    summary: "Passing learners split the failing learner's deduction.",
    proved:
      "Three wallets locked 20 each. Two passed and one failed with a 10 deduction. Each passing wallet ended with 24, the failing wallet with 10, and 2 went to the reserve. The vault closed at 0.",
    account: { label: "Cohort policy", address: "Dgvx5ryWUm9iWZGNn9BZedrAHaGpymxETwudKwnUqEH1" },
    doc: "docs/lock-in-v1.2-batch5-devnet-evidence.md",
  },
  {
    id: "self-paced",
    date: "2026-12-09",
    dateLabel: "Dec 9, 2026",
    title: "Personal deadlines and one extension",
    summary: "Each learner ran on their own clock and settled alone.",
    proved:
      "Two learners locked at different times and got their own cutoffs. One used a single extension. Each settled independently, 40 was refunded in total, and both vaults ended at 0.",
    account: {
      label: "Self-paced policy",
      address: "5VsnseFtFMz5bLEGrFP1WbXZaaD7FzsJzx7zycPhm5nT",
    },
    doc: "docs/lock-in-self-paced-devnet-evidence.md",
  },
  {
    id: "hybrid",
    date: "2026-12-09",
    dateLabel: "Dec 9, 2026",
    title: "Stake, course price, and sponsor cashback",
    summary: "The creator was paid and a pass earned cashback.",
    proved:
      "A passing learner got the 20 stake back plus 1 cashback, and the creator received the 3 course price. A learner who left early and was not reviewed in time got all 23 back. All 48 reconciled across wallets and vaults.",
    account: { label: "Hybrid cohort", address: "3uDXco7vxpFp3f526CsCW1urYZHjTmZrozt5gXqgvJH7" },
    doc: "docs/lock-in-hybrid-devnet.md",
  },
  {
    id: "credential",
    date: "2026-12-09",
    dateLabel: "Dec 9, 2026",
    title: "Non-transferable completion credential",
    summary: "A pass minted a credential that cannot be transferred.",
    proved:
      "A passing wallet opted in and received a Token-2022 credential with transfers disabled. A second request returned the same credential, and the Token-2022 program rejected a simulated transfer.",
    account: { label: "Credential mint", address: "mnKcqVam3ikY8N8jJfE8Qo6fxFp78jt5qmihdGseYit" },
    doc: "docs/lock-in-b3-02-credential-devnet-evidence.md",
  },
];

export interface ProofStat {
  value: string;
  label: string;
  tip: string;
  href: string;
}

// Proof strip on the home page. Each number is taken from the EVIDENCE runs above.
export const PROOF_STATS: readonly ProofStat[] = [
  {
    value: String(EVIDENCE.length),
    label: "scenarios run on Devnet",
    tip: "Pass and fail with a bonus pool, self-paced deadlines, a paid course with cashback, and a completion credential.",
    href: "/showcase",
  },
  {
    value: "3 of 3",
    label: "vaults closed at 0",
    tip: "The batch 5 vault and both self-paced vaults ended with nothing left after settlement.",
    href: repoDoc("docs/lock-in-self-paced-devnet-evidence.md"),
  },
  {
    value: "48",
    label: "Test USDC reconciled in one run",
    tip: "The hybrid run: stake, course price, and cashback all balanced across wallets and vaults.",
    href: repoDoc("docs/lock-in-hybrid-devnet.md"),
  },
  {
    value: "1",
    label: "open-source program",
    tip: "One Anchor program on Solana Devnet. The code and every runbook are on GitHub.",
    href: explorerAddress(PROGRAM_ID),
  },
];

export type PolicyKind = "cohort" | "selfPaced" | "hybrid" | "credential";

export interface PolicyType {
  kind: PolicyKind;
  title: string;
  line: string;
  tint: string;
  evidenceId: string;
}

// Policy types shown on the home page. Only types with a Devnet run in EVIDENCE appear.
export const POLICY_TYPES: readonly PolicyType[] = [
  {
    kind: "cohort",
    title: "Fixed cohort",
    line: "Everyone shares one deadline.",
    tint: "tint-sky",
    evidenceId: "batch5",
  },
  {
    kind: "selfPaced",
    title: "Self-paced",
    line: "Each learner gets their own clock.",
    tint: "tint-lilac",
    evidenceId: "self-paced",
  },
  {
    kind: "hybrid",
    title: "Paid course + cashback",
    line: "Course price, plus cashback on a pass.",
    tint: "tint-rose",
    evidenceId: "hybrid",
  },
  {
    kind: "credential",
    title: "Completion credential",
    line: "A proof of passing that cannot be sold.",
    tint: "tint-butter",
    evidenceId: "credential",
  },
];

export const SDK_PREVIEW = `const client = createLockInB2bClient({
  baseUrl: LOCKIN_API_URL,
  issuerId: "your-issuer-id",
  privateKey: process.env.PARTNER_ED25519_PRIVATE_KEY!,
  internalApiKey: process.env.LOCKIN_PARTNER_API_KEY!,
});

await client.submitResult({ ...learner, outcome: "PASS" });`;

/** The SDK call shown on Console setup and in Docs, so both always show the same code. */
export function buildSdkSnippet(input: {
  issuerId: string;
  organization: string;
  cohortAddress: string;
  courseId: string;
  policyVersion: string;
}): string {
  return `import { createLockInB2bClient } from "@lock-in/web/lib/b2b/sdk";

const client = createLockInB2bClient({
  baseUrl: process.env.LOCKIN_API_URL!,
  issuerId: "${input.issuerId}",
  privateKey: process.env.PARTNER_ED25519_PRIVATE_KEY!,
  internalApiKey: process.env.LOCKIN_PARTNER_API_KEY!,
});

const { result } = await client.submitResult({
  cluster: "devnet",
  commitmentAddress: "<LEARNER_COMMITMENT_PDA>",
  learnerWallet: "<LEARNER_SOLANA_WALLET>",
  cohortAddress: "${input.cohortAddress}",
  cohortId: "<COHORT_UUID>",
  courseId: "${input.courseId}",
  policyVersion: "${input.policyVersion}",
  rubricVersion: "v1",
  outcome: "PASS",
  reason: "Completed required coursework in ${input.organization}.",
  evaluatedAt: new Date().toISOString().replace(/\\.\\d{3}Z$/, "Z"),
});`;
}

export const CURL_SNIPPET = `curl -X POST "$LOCKIN_API_URL/v1/internal/b2b/attestations" \\
  -H "content-type: application/json" \\
  -H "x-lockin-internal-key: $LOCKIN_PARTNER_API_KEY" \\
  -d @signed-attestation.json`;

/** Generating a dedicated Ed25519 signing keypair, shown in Docs and Console setup. */
export const KEYGEN_CLI = `solana-keygen new --no-bip39-passphrase -o partner-signing-key.json
solana-keygen pubkey partner-signing-key.json`;

export const KEYGEN_NODE = `import { Keypair } from "@solana/web3.js";

const keypair = Keypair.generate();
console.log(keypair.publicKey.toBase58()); // paste into Console setup
// Store keypair.secretKey on your backend only, e.g. in your secrets manager.`;

export const KEYGEN_LOAD = `import { readFileSync } from "node:fs";

// The SDK takes the 32-byte seed: the first half of a Solana secret key.
const secretKey = Uint8Array.from(JSON.parse(readFileSync("partner-signing-key.json", "utf8")));
const privateKey = secretKey.slice(0, 32);`;
