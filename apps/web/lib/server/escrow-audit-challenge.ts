import type { components } from "../generated/phase-a";

if (typeof window !== "undefined") {
  throw new Error("Restricted challenge content is served through the server.");
}

export const CHALLENGE_ID = "solana-escrow-audit-challenge" as const;
export const CHALLENGE_SLUG = "solana-escrow-audit-challenge" as const;
export const CHALLENGE_TITLE = "Solana Escrow Audit Challenge";
export const REQUIRED_DISTINCT_COURSES = 2;

export const SOLANA_ESCROW_AUDIT_CHALLENGE: components["schemas"]["ChallengeContentResponse"] = {
  challengeId: CHALLENGE_ID,
  slug: CHALLENGE_SLUG,
  title: CHALLENGE_TITLE,
  version: "b5-escrow-audit-v1",
  summaryNote:
    "Inspect a complete v2 Lock-In Devnet cohort lifecycle and verify escrow conservation, bonus pool caps, and reserve settlement independently from chain state.",
  tasks: [
    {
      id: "audit-task-01-slash-routing",
      number: "01",
      title: "Trace v2 slash routing into the cohort bonus vault",
      duration: "20 min",
      brief:
        "Inspect a confirmed v2 settle_commitment_v2 transaction for a failed commitment and prove that the principal refund went to the learner ATA while the slashed share landed in the cohort bonusVault ATA.",
      deliverables: [
        "Record the preTokenBalances and postTokenBalances deltas in atomic Test USDC units.",
        "Confirm the bonusVault owner matches the canonical CohortBonusPool PDA.",
        "Verify principal equals refund plus slash with zero dust lost.",
      ],
    },
    {
      id: "audit-task-02-bonus-cap",
      number: "02",
      title: "Recompute bonus cap and floor rounding invariants",
      duration: "20 min",
      brief:
        "Using CohortBonusPool snapshot fields (slashRecorded, protocolFeeBps, bonusCapBps, passingStakeTotal), verify each passing learner's capped bonus claim against the actual on-chain claim_bonus_v2 payout.",
      deliverables: [
        "Compute the uncapped pro-rata share using BigInt floor division.",
        "Apply bonusCapBps (20%) to confirm the payout cap matches the on-chain transfer.",
        "Confirm BonusClaim PDA uniqueness prevents a second claim for the same commitment.",
      ],
    },
    {
      id: "audit-task-03-pool-closure",
      number: "03",
      title: "Verify permissionless pool closure and reserve reconciliation",
      duration: "20 min",
      brief:
        "Audit a close_bonus_pool_v2 transaction executed after claimDeadlineAt and verify that all unallocated vault funds moved to the configured reserve destination leaving a zero vault balance.",
      deliverables: [
        "Verify the closure transaction blockTime is greater than or equal to claimDeadlineAt.",
        "Confirm CohortBonusPool.status transitioned to CLOSED and bonusVault balance equals 0.",
        "Reconcile cohort totals: total principal = total refunds + total slash, and total slash = fee + bonusPaid + reserve.",
      ],
    },
  ],
};
