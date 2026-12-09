import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MemoryAuthStore } from "../lib/server/auth";
import { hashSessionToken } from "../lib/server/crypto";
import {
  CHALLENGE_SLUG,
  SOLANA_ESCROW_AUDIT_CHALLENGE,
} from "../lib/server/escrow-audit-challenge";
import type { ApprovedCohortCourseMapping } from "../lib/server/pass-proof";
import {
  type ReputationDependencies,
  respondToChallengeContent,
  respondToChallengeEligibility,
} from "../lib/server/reputation-service";
import type { OnChainCommitment } from "../lib/server/solana";
import {
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

const COURSE_1_ID = "9e3e183e-c378-47c5-a189-24a546c2ebd1";
const COURSE_2_ID = "8f4b2b10-5c73-4f16-9d42-3a8e1b02c102";

async function createReputationHarness(expiresAt = new Date("2100-01-01T00:00:00Z")) {
  const cohort1A = createTestCohortAndConfig();
  const cohort1B = createTestCohortAndConfig();
  const cohort2 = createTestCohortAndConfig();

  const learner = createTestWallet();
  const otherLearner = createTestWallet();

  const authStore = new MemoryAuthStore();
  const learnerToken = `rep-session-${randomUUID()}`;
  await authStore.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(learnerToken, cohort1A.config.sessionSecret),
    wallet: learner.address,
    expiresAt,
  });

  const approvedCohorts: ApprovedCohortCourseMapping[] = [
    {
      policyAddress: cohort1A.cohort.cohortAddress,
      cohortId: cohort1A.cohort.cohortId,
      courseId: COURSE_1_ID,
      courseTitle: "Solana Foundations",
      courseUrl: "/courses/solana-foundations",
    },
    {
      policyAddress: cohort1B.cohort.cohortAddress,
      cohortId: cohort1B.cohort.cohortId,
      courseId: COURSE_1_ID,
      courseTitle: "Solana Foundations",
      courseUrl: "/courses/solana-foundations",
    },
    {
      policyAddress: cohort2.cohort.cohortAddress,
      cohortId: cohort2.cohort.cohortId,
      courseId: COURSE_2_ID,
      courseTitle: "Solana Transaction Lab",
      courseUrl: "/courses/solana-transaction-lab",
    },
  ];

  const policies = new Map([
    [
      cohort1A.cohort.cohortAddress,
      { cohortId: cohort1A.cohort.cohortId, rubricVersion: cohort1A.cohort.rubricVersion },
    ],
    [
      cohort1B.cohort.cohortAddress,
      { cohortId: cohort1B.cohort.cohortId, rubricVersion: cohort1B.cohort.rubricVersion },
    ],
    [
      cohort2.cohort.cohortAddress,
      { cohortId: cohort2.cohort.cohortId, rubricVersion: cohort2.cohort.rubricVersion },
    ],
  ]);

  const commitments = new Map<string, OnChainCommitment>();
  const policyLookups: string[] = [];
  let failRpc = false;

  const dependencies: ReputationDependencies = {
    config: cohort1A.config,
    approvedCohorts,
    getAuthStore: () => authStore,
    getChainReader: () => ({
      async getPolicyMeta(policyAddress: string) {
        policyLookups.push(policyAddress);
        if (failRpc) throw new Error("Simulated RPC outage");
        return policies.get(policyAddress) ?? null;
      },
      async getCommitmentByAddress(address: string) {
        if (failRpc) throw new Error("Simulated RPC outage");
        return commitments.get(address) ?? null;
      },
    }),
  };

  return {
    cohort1A: cohort1A.cohort,
    cohort1B: cohort1B.cohort,
    cohort2: cohort2.cohort,
    learner,
    otherLearner,
    cookie: `lockin_session=${learnerToken}`,
    commitments,
    policyLookups,
    dependencies,
    setFailRpc(value: boolean) {
      failRpc = value;
    },
  };
}

test("B5-02 two distinct verified course PASSes qualify wallet and unlock direct challenge route", async () => {
  const harness = await createReputationHarness();

  const c1 = createActiveCommitment(harness.cohort1A, harness.learner.address);
  const c2 = createActiveCommitment(harness.cohort2, harness.learner.address);
  harness.commitments.set(c1.address, {
    ...c1,
    state: "SETTLED",
    outcome: "PASS",
    finalizedAt: c1.lockedAt + 1000,
    settledAt: c1.lockedAt + 1050,
  });
  harness.commitments.set(c2.address, {
    ...c2,
    state: "FINAL",
    outcome: "PASS",
    finalizedAt: c2.lockedAt + 2000,
  });

  const eligRes = await respondToChallengeEligibility(harness.cookie, harness.dependencies);
  assert.equal(eligRes.status, 200);
  assert.equal(eligRes.headers.get("cache-control"), "no-store");
  const eligBody = await eligRes.json();
  assertMatchesOpenApiSchema("ChallengeEligibilityResponse", eligBody);
  assert.equal(eligBody.eligible, true);
  assert.equal(eligBody.qualifiedCount, 2);
  assert.equal(eligBody.remainingRequired, 0);
  assert.equal(eligBody.duplicateCompletionsExcluded, 0);
  assert.equal(eligBody.countedCourses.length, 2);

  const challengeRes = await respondToChallengeContent(
    harness.cookie,
    CHALLENGE_SLUG,
    harness.dependencies,
  );
  assert.equal(challengeRes.status, 200);
  assert.equal(challengeRes.headers.get("cache-control"), "no-store");
  const challengeBody = await challengeRes.json();
  assertMatchesOpenApiSchema("ChallengeContentResponse", challengeBody);
  assert.equal(challengeBody.slug, CHALLENGE_SLUG);
  assert.equal(challengeBody.tasks.length, SOLANA_ESCROW_AUDIT_CHALLENGE.tasks.length);
});

test("B5-02 single PASS and duplicate same-course PASSes across two cohorts remain locked (403)", async () => {
  const harness = await createReputationHarness();

  // Case 1: Only 1 PASS in Course 1.
  const pass1A = createActiveCommitment(harness.cohort1A, harness.learner.address);
  harness.commitments.set(pass1A.address, {
    ...pass1A,
    state: "SETTLED",
    outcome: "PASS",
    finalizedAt: pass1A.lockedAt + 1000,
  });

  const singleRes = await respondToChallengeEligibility(harness.cookie, harness.dependencies);
  assert.equal(singleRes.status, 200);
  const singleBody = await singleRes.json();
  assertMatchesOpenApiSchema("ChallengeEligibilityResponse", singleBody);
  assert.equal(singleBody.eligible, false);
  assert.equal(singleBody.qualifiedCount, 1);
  assert.equal(singleBody.remainingRequired, 1);
  assert.equal(singleBody.duplicateCompletionsExcluded, 0);

  const lockedSingle = await respondToChallengeContent(
    harness.cookie,
    CHALLENGE_SLUG,
    harness.dependencies,
  );
  assert.equal(lockedSingle.status, 403);
  assert.equal((await lockedSingle.json()).code, "CHALLENGE_LOCKED");

  // Case 2: Second PASS in a DIFFERENT cohort for the SAME courseId -> deduplicated to 1!
  const pass1B = createActiveCommitment(harness.cohort1B, harness.learner.address);
  harness.commitments.set(pass1B.address, {
    ...pass1B,
    state: "FINAL",
    outcome: "PASS",
    finalizedAt: pass1B.lockedAt + 2000,
  });

  const dupRes = await respondToChallengeEligibility(harness.cookie, harness.dependencies);
  assert.equal(dupRes.status, 200);
  const dupBody = await dupRes.json();
  assertMatchesOpenApiSchema("ChallengeEligibilityResponse", dupBody);
  assert.equal(dupBody.eligible, false);
  assert.equal(dupBody.qualifiedCount, 1);
  assert.equal(dupBody.remainingRequired, 1);
  assert.equal(dupBody.duplicateCompletionsExcluded, 1);
  assert.equal(dupBody.countedCourses.length, 1);

  const lockedDup = await respondToChallengeContent(
    harness.cookie,
    CHALLENGE_SLUG,
    harness.dependencies,
  );
  assert.equal(lockedDup.status, 403);
  assert.equal((await lockedDup.json()).code, "CHALLENGE_LOCKED");
});

test("B5-02 ignores other wallet's PASS proofs, non-PASS outcomes, and checks 401/404/503 cleanly", async () => {
  const harness = await createReputationHarness();

  // Another wallet's PASS on Course 1 & Course 2 must never count for session wallet.
  const otherC1 = createActiveCommitment(harness.cohort1A, harness.otherLearner.address);
  const otherC2 = createActiveCommitment(harness.cohort2, harness.otherLearner.address);
  const myC1Pda = createActiveCommitment(harness.cohort1A, harness.learner.address);
  const myC2Pda = createActiveCommitment(harness.cohort2, harness.learner.address);

  // Even if someone returned another learner's commitment or a FAIL commitment under our PDA:
  harness.commitments.set(myC1Pda.address, {
    ...otherC1,
    address: myC1Pda.address,
    state: "SETTLED",
    outcome: "PASS",
  });
  harness.commitments.set(myC2Pda.address, {
    ...myC2Pda,
    state: "SETTLED",
    outcome: "FAIL",
  });
  harness.commitments.set(otherC2.address, {
    ...otherC2,
    state: "SETTLED",
    outcome: "PASS",
  });

  const eligRes = await respondToChallengeEligibility(harness.cookie, harness.dependencies);
  assert.equal(eligRes.status, 200);
  const eligBody = await eligRes.json();
  assert.equal(eligBody.eligible, false);
  assert.equal(eligBody.qualifiedCount, 0);
  assert.equal(eligBody.remainingRequired, 2);

  // 401 unauthenticated & expired session before any RPC.
  const expired = await createReputationHarness(new Date(0));
  const unauthRes = await respondToChallengeEligibility(null, expired.dependencies);
  assert.equal(unauthRes.status, 401);
  const expiredRes = await respondToChallengeContent(
    expired.cookie,
    "unknown-challenge",
    expired.dependencies,
  );
  assert.equal(expiredRes.status, 401);
  assert.deepEqual(expired.policyLookups, []);

  // 404 unknown slug before RPC for valid session.
  const fresh = await createReputationHarness();
  const notFoundRes = await respondToChallengeContent(
    fresh.cookie,
    "unknown-challenge",
    fresh.dependencies,
  );
  assert.equal(notFoundRes.status, 404);
  assert.equal((await notFoundRes.json()).code, "CHALLENGE_NOT_FOUND");
  assert.deepEqual(fresh.policyLookups, []);

  // 503 RPC outage.
  fresh.setFailRpc(true);
  const outageElig = await respondToChallengeEligibility(fresh.cookie, fresh.dependencies);
  assert.equal(outageElig.status, 503);
  const outageContent = await respondToChallengeContent(
    fresh.cookie,
    CHALLENGE_SLUG,
    fresh.dependencies,
  );
  assert.equal(outageContent.status, 503);
});

test("B5-02 live browser bundle excludes server-only challenge task content", () => {
  const staticDir = fileURLToPath(new URL("../.next/static/", import.meta.url));
  if (!existsSync(staticDir)) return;

  const forbidden = [
    SOLANA_ESCROW_AUDIT_CHALLENGE.summaryNote,
    ...SOLANA_ESCROW_AUDIT_CHALLENGE.tasks.map((task) => task.brief),
  ];

  for (const name of readdirSync(staticDir, { encoding: "utf8", recursive: true })) {
    if (!name.endsWith(".js")) continue;
    const bundle = readFileSync(join(staticDir, name), "utf8");
    for (const snippet of forbidden) {
      assert.equal(
        bundle.includes(snippet),
        false,
        `Browser bundle ${name} must not contain restricted challenge task content`,
      );
    }
  }
});
