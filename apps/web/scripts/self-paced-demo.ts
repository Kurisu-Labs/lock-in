import assert from "node:assert/strict";
import { formatUsdcAmount } from "../lib/format";
import {
  type SelfPacedCommitment,
  type SelfPacedPolicy,
  cancelAfterReviewTimeout,
  extendDeadline,
  lockPrincipal,
  recordPass,
  settlePrincipal,
  submitEvidence,
} from "./self-paced-model";

const at = (iso: string) => Date.parse(iso) / 1000;
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const amount = (units: bigint) => formatUsdcAmount(units.toString(), 6);
const day = 86_400;
const policy: SelfPacedPolicy = {
  enrollmentOpensAt: at("2027-01-05T09:00:00Z"),
  enrollmentClosesAt: at("2027-01-05T13:00:00Z"),
  courseDurationSeconds: 14 * day,
  extensionSeconds: day,
  reviewSeconds: 2 * day,
  principal: BigInt(20_000_000),
};

const initialA = lockPrincipal(policy, "Learner A", at("2027-01-05T10:00:00Z"));
const activeA = extendDeadline(
  initialA,
  initialA.learner,
  at("2027-01-19T09:00:00Z"),
);
const initialB = lockPrincipal(policy, "Learner B", at("2027-01-05T12:00:00Z"));
const submittedB = submitEvidence(
  initialB,
  initialB.learner,
  initialB.cutoffAt - 1,
  {
    idempotencyKey: "b-answer-1",
    evidence: "Completed the self-paced fixture.",
  },
);
const settledB = settlePrincipal(recordPass(submittedB, initialB.cutoffAt));
const settledA = settlePrincipal(
  cancelAfterReviewTimeout(activeA, activeA.reviewDueAt),
);

function learnerRow(
  initial: SelfPacedCommitment,
  current: SelfPacedCommitment,
) {
  return {
    learner: current.learner,
    start: iso(current.lockedAt),
    initialCutoff: iso(initial.cutoffAt),
    effectiveCutoff: iso(current.cutoffAt),
    extendedAt:
      current.extensionUsedAt === null
        ? "Unused"
        : iso(current.extensionUsedAt),
    reviewDue: iso(current.reviewDueAt),
    outcome: current.outcome ?? current.state,
    refunded: amount(current.refunded),
    inVault: amount(current.vaultBalance),
  };
}

console.log("Self-paced demo using synthetic token balances.");
console.log("Learner B settled while learner A was still active.");
console.table([learnerRow(initialA, activeA), learnerRow(initialB, settledB)]);

console.log("Learner A then settled after the initial review deadline.");
console.table([learnerRow(initialA, settledA), learnerRow(initialB, settledB)]);

const locked = settledA.principal + settledB.principal;
const refunded = settledA.refunded + settledB.refunded;
const inVault = settledA.vaultBalance + settledB.vaultBalance;
assert.equal(locked, refunded + inVault);
console.log(
  `Reconciled ${amount(locked)} locked = ${amount(refunded)} refunded + ${amount(inVault)} in vault.`,
);
