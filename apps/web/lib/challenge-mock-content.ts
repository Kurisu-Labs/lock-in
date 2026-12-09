import { CHALLENGE_PUBLIC_SUMMARY, CHALLENGE_SLUG, type ChallengeContentResponse } from "./reputation-challenge";

// Mock-only preview tasks for B5-03 UI demo. Excluded from live builds via NEXT_PUBLIC_LOCKIN_MODE guard.
export const MOCK_ESCROW_AUDIT_CHALLENGE: ChallengeContentResponse = {
  challengeId: CHALLENGE_SLUG,
  slug: CHALLENGE_SLUG,
  title: CHALLENGE_PUBLIC_SUMMARY.title,
  version: "b5-mock-preview-v1",
  summaryNote:
    "Mock challenge workspace preview: verify slash routing, bonus cap math, and reserve closure against a v2 cohort trace.",
  tasks: [
    {
      id: "mock-audit-01",
      number: "01",
      title: "Trace v2 slash routing into the cohort bonus vault",
      duration: "20 min",
      brief:
        "Inspect a mock v2 settle_commitment_v2 trace and confirm the failed principal split matches refund plus slash into bonusVault.",
      deliverables: [
        "Record pre and post token balances in atomic Test USDC units.",
        "Verify bonusVault owner matches the CohortBonusPool PDA.",
      ],
    },
    {
      id: "mock-audit-02",
      number: "02",
      title: "Recompute bonus cap and floor rounding invariants",
      duration: "20 min",
      brief:
        "Recompute pro-rata bonus share with BigInt floor division and confirm the 20% bonusCapBps limit matches the claim payout.",
      deliverables: [
        "Verify floor rounding leaves zero over-allocation across passing wallets.",
        "Confirm BonusClaim PDA enforces single claim per commitment.",
      ],
    },
    {
      id: "mock-audit-03",
      number: "03",
      title: "Verify permissionless pool closure and reserve reconciliation",
      duration: "20 min",
      brief:
        "Check that close_bonus_pool_v2 ran at or after claimDeadlineAt, moved remaining vault funds to reserve, and left vault balance at 0.",
      deliverables: [
        "Confirm CohortBonusPool.status equals CLOSED.",
        "Verify total principal equals refunds plus slash, and slash equals fee plus bonusPaid plus reserve.",
      ],
    },
  ],
};
