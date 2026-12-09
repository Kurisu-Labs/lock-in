import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  COURSE_2_PUBLIC_SUMMARY,
  COURSE_2_SLUG,
  LEARNING_PATH_ID,
  deriveLearningPathAccessFromScenario,
  describeLockedReason,
  getCourse2Step,
  isCourse2Accessible,
  loadRestrictedTransactionLabMock,
} from "../lib/learning-path";
import { DEFAULT_COURSE_SLUG, SCENARIOS, getScenario } from "../lib/policy";

const WEB_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

test("B1-02 learning path fixtures map all four access states accurately", () => {
  const unauth = deriveLearningPathAccessFromScenario(getScenario("unauthenticated"));
  assert.equal(unauth.kind, "unauthenticated");
  assert.equal(unauth.status, 401);
  assert.equal(isCourse2Accessible(unauth), false);

  const unavailable = deriveLearningPathAccessFromScenario(getScenario("chainUnavailable"));
  assert.equal(unavailable.kind, "unavailable");
  assert.equal(unavailable.status, 503);
  assert.equal(isCourse2Accessible(unavailable), false);

  const lockedIds = [
    "eligible",
    "noPermit",
    "active",
    "retakeAvailable",
    "withdrawn",
    "provisionalFail",
    "appealed",
    "finalFail",
    "reviewTimedOut",
    "settledFail",
  ] as const;

  for (const id of lockedIds) {
    const scenario = getScenario(id);
    const access = deriveLearningPathAccessFromScenario(scenario);
    assert.equal(access.kind, "ready", `Expected ready path state for ${id}`);
    assert.equal(access.path.pathId, LEARNING_PATH_ID);
    assert.equal(access.path.steps.length, 2);
    assert.equal(access.path.steps[0]?.slug, DEFAULT_COURSE_SLUG);
    assert.equal(access.path.steps[0]?.status, "AVAILABLE");
    assert.equal(access.path.steps[1]?.slug, COURSE_2_SLUG);
    assert.equal(access.path.steps[1]?.status, "LOCKED");
    assert.equal(isCourse2Accessible(access), false);
    assert.ok(describeLockedReason(scenario).length > 20);
  }

  const unlockedIds = [
    "finalPass",
    "settledPass",
    "settledPassBonusPending",
    "settledPassBonusClaimable",
    "settledPassBonusClaimed",
    "appealOverturned",
  ] as const;

  for (const id of unlockedIds) {
    const access = deriveLearningPathAccessFromScenario(getScenario(id));
    assert.equal(access.kind, "ready", `Expected ready path state for ${id}`);
    assert.equal(access.path.pathId, LEARNING_PATH_ID);
    assert.equal(access.path.steps[0]?.status, "PASSED");
    assert.equal(getCourse2Step(access)?.status, "AVAILABLE");
    assert.equal(isCourse2Accessible(access), true);
  }

  // Ensure every defined scenario in SCENARIOS maps cleanly without throwing.
  for (const scenario of SCENARIOS) {
    const access = deriveLearningPathAccessFromScenario(scenario);
    assert.ok(
      access.kind === "unauthenticated" ||
        access.kind === "unavailable" ||
        access.kind === "ready",
    );
  }
});

test("B1-02 restricted Course 2 lab content loads only when prerequisite PASS is verified", async () => {
  const unauthRes = await loadRestrictedTransactionLabMock(
    deriveLearningPathAccessFromScenario(getScenario("unauthenticated")),
  );
  assert.equal(unauthRes.ok, false);
  if (!unauthRes.ok) {
    assert.equal(unauthRes.status, 401);
  }

  const unavailableRes = await loadRestrictedTransactionLabMock(
    deriveLearningPathAccessFromScenario(getScenario("chainUnavailable")),
  );
  assert.equal(unavailableRes.ok, false);
  if (!unavailableRes.ok) {
    assert.equal(unavailableRes.status, 503);
  }

  const lockedRes = await loadRestrictedTransactionLabMock(
    deriveLearningPathAccessFromScenario(getScenario("active")),
  );
  assert.equal(lockedRes.ok, false);
  if (!lockedRes.ok) {
    assert.equal(lockedRes.status, 403);
  }

  const passRes = await loadRestrictedTransactionLabMock(
    deriveLearningPathAccessFromScenario(getScenario("settledPass")),
  );
  assert.equal(passRes.ok, true);
  if (passRes.ok) {
    assert.equal(passRes.payload.slug, COURSE_2_SLUG);
    assert.equal(passRes.payload.courseId, COURSE_2_PUBLIC_SUMMARY.courseId);
    assert.equal(passRes.payload.exercises.length, COURSE_2_PUBLIC_SUMMARY.exerciseCount);
    for (const ex of passRes.payload.exercises) {
      assert.ok(ex.steps.length >= 2);
      assert.ok(ex.commandSnippet.length > 20);
      assert.ok(ex.verificationChecklist.length >= 2);
    }
  }
});

test("B1-02 boundary: public pages and catalog never statically import restricted Course 2 lab content", () => {
  const publicFiles = [
    "lib/learning-path.ts",
    "lib/policy.ts",
    "app/courses/page.tsx",
    "app/courses/[slug]/page.tsx",
    "app/courses/[slug]/transaction-lab-workspace.tsx",
    "app/paths/page.tsx",
    "app/paths/[slug]/page.tsx",
    "app/paths/_components/learning-path-view.tsx",
  ];

  const staticRestrictedImport =
    /^\s*import\s+[\s\S]*?from\s+["'][^"']*course-2-restricted-lab[^"']*["']/m;

  for (const rel of publicFiles) {
    const content = readFileSync(join(WEB_ROOT, rel), "utf8");
    assert.equal(
      staticRestrictedImport.test(content),
      false,
      `${rel} must not statically import course-2-restricted-lab`,
    );
  }
});

test("B1-02 live-mode builds cannot load the mock lab payload", async (t) => {
  const previous = process.env.NEXT_PUBLIC_LOCKIN_MODE;
  t.after(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_LOCKIN_MODE;
    else process.env.NEXT_PUBLIC_LOCKIN_MODE = previous;
  });
  process.env.NEXT_PUBLIC_LOCKIN_MODE = "live";

  const access = deriveLearningPathAccessFromScenario(getScenario("settledPass"));
  assert.equal(isCourse2Accessible(access), true);
  const response = await loadRestrictedTransactionLabMock(access);
  assert.equal(response.ok, false);
  if (!response.ok) assert.equal(response.status, 503);
  assert.equal("payload" in response, false);
});
