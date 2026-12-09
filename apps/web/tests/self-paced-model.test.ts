import assert from "node:assert/strict";
import test from "node:test";
import {
  type SelfPacedPolicy,
  cancelAfterReviewTimeout,
  extendDeadline,
  lockPrincipal,
  recordPass,
  settlePrincipal,
  submitEvidence,
  withdraw,
} from "../scripts/self-paced-model";

const at = (iso: string) => Date.parse(iso) / 1000;
const day = 86_400;
const principal = BigInt(20_000_000);
const zero = BigInt(0);

const policy: SelfPacedPolicy = {
  enrollmentOpensAt: at("2027-01-05T09:00:00Z"),
  enrollmentClosesAt: at("2027-01-05T13:00:00Z"),
  courseDurationSeconds: 14 * day,
  extensionSeconds: day,
  reviewSeconds: 2 * day,
  principal,
};
const learnerA = () =>
  lockPrincipal(policy, "learner-a", at("2027-01-05T10:00:00Z"));
const learnerB = () =>
  lockPrincipal(policy, "learner-b", at("2027-01-05T12:00:00Z"));
const answer = {
  idempotencyKey: "answer-1",
  evidence: "completed the practice exercise",
};

test("different lock times produce distinct deadlines that remain valid after enrollment closes", () => {
  const a = learnerA();
  const b = learnerB();
  assert.equal(a.cutoffAt, at("2027-01-19T10:00:00Z"));
  assert.equal(b.cutoffAt, at("2027-01-19T12:00:00Z"));
  assert.equal(a.reviewDueAt, at("2027-01-21T10:00:00Z"));
  assert.equal(b.reviewDueAt, at("2027-01-21T12:00:00Z"));
  assert.throws(
    () => lockPrincipal(policy, "late", policy.enrollmentClosesAt),
    /ENROLLMENT_CLOSED/,
  );
  assert.throws(
    () => lockPrincipal(policy, "early", policy.enrollmentOpensAt - 1),
    /ENROLLMENT_CLOSED/,
  );

  const submitted = submitEvidence(a, a.learner, a.cutoffAt - 1, answer);
  assert.equal(submitted.receipt?.receivedAt, a.cutoffAt - 1);
  assert.equal(submitted.cutoffAt, a.cutoffAt);
});

test("one valid extension updates cutoff and review due without changing rejected requests", () => {
  const a = learnerA();
  const extended = extendDeadline(a, a.learner, at("2027-01-19T09:00:00Z"));
  assert.equal(extended.cutoffAt, at("2027-01-20T10:00:00Z"));
  assert.equal(extended.reviewDueAt, at("2027-01-22T10:00:00Z"));
  assert.equal(extended.extensionUsedAt, at("2027-01-19T09:00:00Z"));
  assert.throws(
    () => extendDeadline(extended, a.learner, a.cutoffAt),
    /EXTENSION_CLOSED/,
  );
  assert.throws(
    () => extendDeadline(a, "other-wallet", a.cutoffAt - 1),
    /WRONG_LEARNER/,
  );
  assert.throws(
    () => extendDeadline(a, a.learner, a.cutoffAt),
    /EXTENSION_CLOSED/,
  );
  assert.throws(
    () => extendDeadline(a, a.learner, a.cutoffAt + 1),
    /EXTENSION_CLOSED/,
  );
  assert.equal(a.extensionUsedAt, null);
  assert.equal(a.cutoffAt, at("2027-01-19T10:00:00Z"));
  assert.equal(extended.cutoffAt, at("2027-01-20T10:00:00Z"));

  const withdrawn = withdraw(extended, a.learner, a.cutoffAt);
  assert.equal(withdrawn.cutoffAt, a.cutoffAt);
  assert.equal(withdrawn.reviewDueAt, a.cutoffAt + policy.reviewSeconds);
  assert.throws(
    () => extendDeadline(withdrawn, a.learner, a.cutoffAt),
    /EXTENSION_CLOSED/,
  );

  const b = learnerB();
  const earlyWithdrawal = withdraw(b, b.learner, b.cutoffAt - 60);
  assert.equal(earlyWithdrawal.extensionUsedAt, null);
  assert.throws(
    () => extendDeadline(earlyWithdrawal, b.learner, b.cutoffAt - 59),
    /EXTENSION_CLOSED/,
  );
});

test("submission uses the effective cutoff and replays the original receipt", () => {
  const a = learnerA();
  const extended = extendDeadline(a, a.learner, a.cutoffAt - 1);
  const submitted = submitEvidence(
    extended,
    a.learner,
    extended.cutoffAt - 1,
    answer,
  );
  assert.equal(submitted.receipt?.receivedAt, extended.cutoffAt - 1);
  assert.throws(
    () => submitEvidence(extended, a.learner, extended.cutoffAt, answer),
    /SUBMISSION_CLOSED/,
  );
  assert.equal(
    submitEvidence(submitted, a.learner, extended.cutoffAt + 1, answer),
    submitted,
  );
  assert.throws(
    () =>
      submitEvidence(submitted, a.learner, extended.cutoffAt + 1, {
        ...answer,
        evidence: "different work",
      }),
    /IDEMPOTENCY_CONFLICT/,
  );
  assert.throws(
    () =>
      submitEvidence(submitted, "other-wallet", extended.cutoffAt - 1, answer),
    /WRONG_LEARNER/,
  );
});

test("one learner receives a PASS refund while the other can time out independently", () => {
  const a = learnerA();
  const b = learnerB();
  const submittedB = submitEvidence(b, b.learner, b.cutoffAt - 1, answer);
  const passedB = recordPass(submittedB, b.cutoffAt);
  assert.throws(() => settlePrincipal(b), /COMMITMENT_NOT_FINAL/);
  const settledB = settlePrincipal(passedB);
  assert.equal(settledB.outcome, "PASS");
  assert.equal(settledB.vaultBalance, zero);
  assert.equal(settledB.refunded, principal);
  assert.equal(a.state, "ACTIVE");
  assert.equal(a.vaultBalance, principal);
  assert.throws(() => settlePrincipal(settledB), /COMMITMENT_NOT_FINAL/);

  assert.throws(
    () => cancelAfterReviewTimeout(a, a.reviewDueAt - 1),
    /REVIEW_STILL_OPEN/,
  );
  assert.throws(() => recordPass(submittedB, b.reviewDueAt), /REVIEW_EXPIRED/);
  const settledA = settlePrincipal(cancelAfterReviewTimeout(a, a.reviewDueAt));
  assert.equal(settledA.outcome, "CANCELLED");
  assert.equal(settledA.vaultBalance + settledB.vaultBalance, zero);
  assert.equal(settledA.refunded + settledB.refunded, principal * BigInt(2));
});
