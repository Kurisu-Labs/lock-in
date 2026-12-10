// Every external fact on the Protocol site comes from this file, with its source.

export const REPO_URL = "https://github.com/Kurisu-Labs/lock-in";
export const LEARN_URL = "https://lock-in-omega-ten.vercel.app/courses";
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
    proved:
      "Two learners locked at different times and got their own cutoffs. One used a single extension. Each settled independently, 40 was refunded in total, and both vaults ended at 0.",
    account: { label: "Self-paced policy", address: "5VsnseFtFMz5bLEGrFP1WbXZaaD7FzsJzx7zycPhm5nT" },
    doc: "docs/lock-in-self-paced-devnet-evidence.md",
  },
  {
    id: "hybrid",
    date: "2026-12-09",
    dateLabel: "Dec 9, 2026",
    title: "Stake, course price, and sponsor cashback",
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
    proved:
      "A passing wallet opted in and received a Token-2022 credential with transfers disabled. A second request returned the same credential, and the Token-2022 program rejected a simulated transfer.",
    account: { label: "Credential mint", address: "mnKcqVam3ikY8N8jJfE8Qo6fxFp78jt5qmihdGseYit" },
    doc: "docs/lock-in-b3-02-credential-devnet-evidence.md",
  },
];
