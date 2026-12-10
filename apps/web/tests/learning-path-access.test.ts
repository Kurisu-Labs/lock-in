import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { GET as getLab } from "../app/v1/courses/[slug]/lab/route";
import { GET as getProgress } from "../app/v1/learning-path/route";
import { MemoryAuthStore } from "../lib/server/auth";
import { buildApprovedCohortMappings } from "../lib/server/pass-proof";
import { hashSessionToken } from "../lib/server/crypto";
import {
  respondToCourseLab,
  respondToLearningPath,
} from "../lib/server/learning-path-service";
import { SOLANA_TRANSACTION_LAB } from "../lib/server/solana-transaction-lab";
import type { OnChainCommitment } from "../lib/server/solana";
import {
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

const labSlug = "solana-transaction-lab";
const labId = "8f4b2b10-5c73-4f16-9d42-3a8e1b02c102";

async function setup(expiresAt = new Date("2100-01-01T00:00:00Z")) {
  const { config, cohort } = createTestCohortAndConfig();
  const learner = createTestWallet().address;
  const otherLearner = createTestWallet().address;
  const otherPolicy = createTestCohortAndConfig().cohort.cohortAddress;
  const store = new MemoryAuthStore();
  const cookie = "lockin_session=test-learner-session";
  await store.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken("test-learner-session", config.sessionSecret),
    wallet: learner,
    expiresAt,
  });
  const active = createActiveCommitment(cohort, learner);
  const checks = { policies: [] as string[], commitments: [] as string[] };
  let current: OnChainCommitment | null = {
    ...active,
    state: "FINAL",
    outcome: "PASS",
  };
  let unavailable = false;
  let missingPolicy = false;
  const dependencies = {
    config,
    getAuthStore: () => store,
    getChainReader: () => ({
      async getPolicyMeta(address: string) {
        checks.policies.push(address);
        if (unavailable) throw new Error("RPC down");
        return missingPolicy
          ? null
          : { cohortId: cohort.cohortId, rubricVersion: cohort.rubricVersion };
      },
      async getCommitmentByAddress(address: string) {
        checks.commitments.push(address);
        return current;
      },
    }),
  };
  return {
    cookie,
    active,
    learner,
    otherLearner,
    otherPolicy,
    checks,
    dependencies,
    setCommitment: (commitment: OnChainCommitment | null) => {
      current = commitment;
    },
    makeUnavailable: () => {
      unavailable = true;
    },
    removePolicy: () => {
      missingPolicy = true;
    },
  };
}

async function expectError(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assertMatchesOpenApiSchema("Error", body);
  assert.equal(body.code, code);
  assert.equal("exercises" in body, false);
}

test("the two private GET routes reject requests without a wallet session", async () => {
  const request = new NextRequest("http://localhost");
  await expectError(await getProgress(request), 401, "UNAUTHENTICATED");
  await expectError(
    await getLab(request, { params: Promise.resolve({ slug: labSlug }) }),
    401,
    "UNAUTHENTICATED",
  );
});

test("course progress and lab grant access on FINAL or SETTLED PASS for the session wallet and approved policy", async () => {
  const fixture = await setup();
  for (const state of ["FINAL", "SETTLED"] as const) {
    fixture.setCommitment({ ...fixture.active, state, outcome: "PASS" });
    const progress = await respondToLearningPath(
      fixture.cookie,
      fixture.dependencies,
    );
    const lab = await respondToCourseLab(
      fixture.cookie,
      labSlug,
      fixture.dependencies,
    );
    assert.equal(progress.status, 200);
    assert.equal(lab.status, 200);
    assert.equal(progress.headers.get("cache-control"), "no-store");
    assert.equal(lab.headers.get("cache-control"), "no-store");
    const projection = await progress.json();
    const content = await lab.json();
    assertMatchesOpenApiSchema("LearningPathResponse", projection);
    assertMatchesOpenApiSchema("CourseLabResponse", content);
    assert.deepEqual(
      projection.steps.map((step: { status: string }) => step.status),
      ["PASSED", "AVAILABLE"],
    );
    assert.equal(content.courseId, labId);
    assert.equal(content.slug, labSlug);
    assert.equal(content.exercises.length, 3);
    assert.equal("exercises" in projection, false);
  }
  assert.deepEqual(
    new Set(fixture.checks.commitments),
    new Set([fixture.active.address]),
  );
  assert.deepEqual(
    new Set(fixture.checks.policies),
    new Set([fixture.dependencies.config.cohortAddress]),
  );
});

test("unmet prerequisites lock progress and return 403 on a direct lab request", async () => {
  const fixture = await setup();
  const active = fixture.active;
  const pass = { ...active, state: "SETTLED", outcome: "PASS" } as const;
  for (const commitment of [
    null,
    active,
    { ...active, state: "PROVISIONAL_FAIL" } as const,
    { ...active, state: "APPEALED" } as const,
    { ...active, state: "SETTLED", outcome: "FAIL" } as const,
    { ...active, state: "FINAL", outcome: "CANCELLED" } as const,
    { ...pass, learner: fixture.otherLearner },
    { ...pass, policyAddress: fixture.otherPolicy },
    { ...pass, address: fixture.otherLearner },
  ]) {
    fixture.setCommitment(commitment);
    const progress = await respondToLearningPath(
      fixture.cookie,
      fixture.dependencies,
    );
    assert.equal(progress.status, 200);
    assert.deepEqual(
      (await progress.json()).steps.map(
        (step: { status: string }) => step.status,
      ),
      ["AVAILABLE", "LOCKED"],
    );
    await expectError(
      await respondToCourseLab(fixture.cookie, labSlug, fixture.dependencies),
      403,
      "COURSE_LOCKED",
    );
  }
});

test("a previous approved cohort still unlocks the lab after enrollment switches", async () => {
  const fixture = await setup();
  const originalConfig = fixture.dependencies.config;
  const approved = buildApprovedCohortMappings(originalConfig, "");
  const current = { ...approved[0], policyAddress: fixture.otherPolicy };
  const dependencies = {
    ...fixture.dependencies,
    config: { ...originalConfig, cohortAddress: fixture.otherPolicy },
    approvedCohorts: [current, ...approved],
  };

  assert.equal((await respondToCourseLab(fixture.cookie, labSlug, dependencies)).status, 200);
  assert.deepEqual(
    new Set(fixture.checks.policies),
    new Set([current.policyAddress, originalConfig.cohortAddress]),
  );

  fixture.setCommitment(null);
  await expectError(
    await respondToCourseLab(fixture.cookie, labSlug, dependencies),
    403,
    "COURSE_LOCKED",
  );
});

test("expired sessions return 401 and unknown labs return 404 before any RPC", async () => {
  const expired = await setup(new Date(0));
  await expectError(
    await respondToLearningPath(expired.cookie, expired.dependencies),
    401,
    "UNAUTHENTICATED",
  );
  await expectError(
    await respondToCourseLab(
      expired.cookie,
      "unknown-lab",
      expired.dependencies,
    ),
    401,
    "UNAUTHENTICATED",
  );
  assert.deepEqual(expired.checks.policies, []);
  const active = await setup();
  await expectError(
    await respondToCourseLab(active.cookie, "unknown-lab", active.dependencies),
    404,
    "COURSE_NOT_FOUND",
  );
  assert.deepEqual(active.checks.policies, []);
});

test("both endpoints return 503 if RPC or the approved policy cannot establish eligibility", async () => {
  for (const disable of ["makeUnavailable", "removePolicy"] as const) {
    const fixture = await setup();
    fixture[disable]();
    await expectError(
      await respondToLearningPath(fixture.cookie, fixture.dependencies),
      503,
      "TEMPORARILY_UNAVAILABLE",
    );
    await expectError(
      await respondToCourseLab(fixture.cookie, labSlug, fixture.dependencies),
      503,
      "TEMPORARILY_UNAVAILABLE",
    );
  }
});

test("the built browser bundle excludes live lab content", () => {
  const directory = fileURLToPath(new URL("../.next/static/", import.meta.url));
  if (!existsSync(directory)) return;
  const restrictedText = [
    SOLANA_TRANSACTION_LAB.summaryNote,
    ...SOLANA_TRANSACTION_LAB.exercises.map(({ objective }) => objective),
  ];
  for (const name of readdirSync(directory, {
    encoding: "utf8",
    recursive: true,
  })) {
    if (name.endsWith(".js")) {
      const bundle = readFileSync(join(directory, name), "utf8");
      assert(!restrictedText.some((text) => bundle.includes(text)), name);
    }
  }
});
