import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { GRADED_QUESTIONS, PRACTICE_QUESTIONS } from "../lib/course-content";
import { getMyCommitmentProjection } from "../lib/server/commitment-service";
import { getPublishedCourse } from "../lib/server/course-service";
import {
  GRADED_QUIZ_ANSWER_KEY,
  GRADED_QUIZ_RUBRIC_CONFIG,
  getGradedQuizAnswerKey,
  validateGradedQuizKeyIntegrity,
} from "../lib/server/graded-quiz-key";
import {
  MemorySubmissionStore,
  recordLearnerSubmission,
} from "../lib/server/submission-service";
import {
  FakeChainClient,
  MemoryPrivateLearningReader,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

const WEB_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

function walkFiles(dir: string, predicate: (filePath: string) => boolean): string[] {
  const results: string[] = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, predicate));
    } else if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

test("Graded quiz separation: public prompts exclude answer keys while practice feedback remains intact", () => {
  assert.ok(GRADED_QUESTIONS.length > 0);
  for (const question of GRADED_QUESTIONS) {
    const keys = Object.keys(question).sort();
    assert.deepEqual(keys, ["options", "prompt", "questionId"]);
    assert.equal("correctOptionId" in question, false);
    assert.equal("explanation" in question, false);
    assert.ok(question.options.length >= 2);
  }

  assert.ok(PRACTICE_QUESTIONS.length > 0);
  for (const practice of PRACTICE_QUESTIONS) {
    assert.equal(typeof practice.correctOptionId, "string");
    assert.ok(practice.correctOptionId.length > 0);
    assert.equal(typeof practice.explanation, "string");
    assert.ok(practice.explanation.length > 0);
    assert.ok(practice.options.some((opt) => opt.optionId === practice.correctOptionId));
  }

  validateGradedQuizKeyIntegrity();
  const keyMap = getGradedQuizAnswerKey();
  assert.equal(keyMap.size, GRADED_QUESTIONS.length);
  assert.equal(GRADED_QUIZ_RUBRIC_CONFIG.totalQuestions, GRADED_QUESTIONS.length);
  assert.equal(GRADED_QUIZ_RUBRIC_CONFIG.passingScore, GRADED_QUESTIONS.length);
});

test("Graded quiz boundary: no client-reachable source module imports server-only modules", () => {
  const clientFiles = [
    ...walkFiles(join(WEB_ROOT, "app"), (fullPath) => {
      const rel = relative(WEB_ROOT, fullPath).replace(/\\/g, "/");
      return /\.(ts|tsx)$/.test(rel) && !rel.startsWith("app/v1/");
    }),
    ...walkFiles(join(WEB_ROOT, "lib", "client"), (fullPath) => /\.(ts|tsx)$/.test(fullPath)),
    join(WEB_ROOT, "lib", "course-content.ts"),
    join(WEB_ROOT, "lib", "policy.ts"),
  ];

  const forbiddenGradingImport =
    /from\s+["'][^"']*(?:graded-quiz-key|course-grading|review-routing)[^"']*["']/;
  const forbiddenServerImport = /from\s+["'][^"']*(?:lib\/server|server\/)[^"']*["']/;
  const allowedServerComponentPages = new Set(["app/verify/[id]/page.tsx"]);

  for (const filePath of clientFiles) {
    const content = readFileSync(filePath, "utf8");
    const rel = relative(WEB_ROOT, filePath).replace(/\\/g, "/");
    assert.equal(
      forbiddenGradingImport.test(content),
      false,
      `App/client file ${rel} must not import private quiz grading modules.`,
    );
    if (allowedServerComponentPages.has(rel)) {
      assert.equal(
        /^\s*["']use client["']/.test(content),
        false,
        `Server page ${rel} must not have a "use client" directive.`,
      );
      continue;
    }
    assert.equal(
      forbiddenServerImport.test(content),
      false,
      `Client-reachable file ${rel} must not import server-only modules.`,
    );
  }
});

test("Graded quiz API responses never leak answer keys or grading explanations", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const chain = new FakeChainClient(cohort, active.lockedAt + 60);
  chain.permits.add(wallet.address);
  chain.commitments.set(wallet.address, active);
  const learning = new MemoryPrivateLearningReader();
  const submissionStore = new MemorySubmissionStore();

  const courseRes = await getPublishedCourse(chain, config);
  const commitmentRes = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  const validSubmitRes = await recordLearnerSubmission(chain, submissionStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: {
      answers: [
        { questionId: "account-owner", optionId: "wallet-address" },
        { questionId: "token-balance-check", optionId: "memo-text" },
        { questionId: "escrow-recovery", optionId: "slashed" },
      ],
      artifactUrl: "https://example.test/proof",
    },
    config,
    now: new Date((active.cutoffAt - 60) * 1000),
  });
  const badOptionRes = await recordLearnerSubmission(chain, submissionStore, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: {
      answers: [{ questionId: "account-owner", optionId: "invalid-choice" }],
    },
    config,
    now: new Date((active.cutoffAt - 50) * 1000),
  });

  const serializedResponses = [
    JSON.stringify(courseRes),
    JSON.stringify(commitmentRes),
    JSON.stringify(validSubmitRes),
    JSON.stringify(badOptionRes),
  ];

  const forbiddenTokens = [
    "correctOptionId",
    "answerKey",
    "GRADED_QUIZ_ANSWER_KEY",
    ...GRADED_QUIZ_ANSWER_KEY.map((entry) => entry.explanation),
  ];

  for (const payload of serializedResponses) {
    for (const token of forbiddenTokens) {
      assert.equal(
        payload.includes(token),
        false,
        `Learner API response leaked forbidden grading token: "${token}"`,
      );
    }
  }
});

test("Built client bundle (.next/static) contains no graded quiz answer keys or explanations", () => {
  const staticDir = join(WEB_ROOT, ".next", "static");
  if (!existsSync(staticDir)) {
    return;
  }

  const bundleFiles = walkFiles(staticDir, (fullPath) => /\.(js|mjs|json)$/.test(fullPath));
  assert.ok(bundleFiles.length > 0, "Expected compiled client chunks inside .next/static");

  const forbiddenStrings = [
    "GRADED_QUIZ_ANSWER_KEY",
    "graded-quiz-key",
    "course-grading",
    "review-routing",
    "evaluateSubmissionMilestones",
    "classifyCommitmentReviewRoute",
    ...GRADED_QUIZ_ANSWER_KEY.map((entry) => entry.explanation),
    ...GRADED_QUIZ_ANSWER_KEY.map((entry) => `correctOptionId:"${entry.correctOptionId}"`),
    ...GRADED_QUIZ_ANSWER_KEY.map((entry) => `"correctOptionId":"${entry.correctOptionId}"`),
  ];

  for (const filePath of bundleFiles) {
    const content = readFileSync(filePath, "utf8");
    const rel = relative(WEB_ROOT, filePath).replace(/\\/g, "/");
    for (const secret of forbiddenStrings) {
      assert.equal(
        content.includes(secret),
        false,
        `Client bundle ${rel} leaked graded quiz grading data: "${secret}"`,
      );
    }
  }
});
