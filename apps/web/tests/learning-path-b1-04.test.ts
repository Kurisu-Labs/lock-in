import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type { ApiResponse } from "../lib/client/api";
import type { components } from "../lib/generated/phase-a";
import {
  COURSE_2_SLUG,
  LEARNING_PATH_FIXTURES,
  type LearningPathResponse,
  type RestrictedTransactionLabPayload,
  isCourse2Accessible,
  loadRestrictedTransactionLab,
  mapCourseLabApiResponse,
  mapLearningPathApiResponse,
} from "../lib/learning-path";
import { MemoryAuthStore } from "../lib/server/auth";
import { hashSessionToken } from "../lib/server/crypto";
import {
  respondToCourseLab,
  respondToLearningPath,
} from "../lib/server/learning-path-service";
import type { PassProofChainReader } from "../lib/server/pass-proof";
import type { OnChainCommitment } from "../lib/server/solana";
import { SOLANA_TRANSACTION_LAB } from "../lib/server/solana-transaction-lab";
import {
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

async function toApiResponse<T>(response: Response): Promise<ApiResponse<T>> {
  const payload = (await response.json()) as unknown;
  if (response.ok) {
    return { ok: true, status: response.status, data: payload as T };
  }
  return {
    ok: false,
    status: response.status,
    error: payload as components["schemas"]["Error"],
  };
}

async function createLiveIntegrationHarness() {
  const { cohort, config } = createTestCohortAndConfig();
  const authStore = new MemoryAuthStore();
  const walletA = createTestWallet();
  const walletB = createTestWallet();

  const tokenA = `session-a-${randomUUID()}`;
  const tokenB = `session-b-${randomUUID()}`;
  const expiresAt = new Date("2100-01-01T00:00:00Z");

  await authStore.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(tokenA, config.sessionSecret),
    wallet: walletA.address,
    expiresAt,
  });
  await authStore.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(tokenB, config.sessionSecret),
    wallet: walletB.address,
    expiresAt,
  });

  const commitmentA = createActiveCommitment(cohort, walletA.address);
  const commitmentB = createActiveCommitment(cohort, walletB.address);
  const commitments = new Map<string, OnChainCommitment>([
    [commitmentA.address, { ...commitmentA, state: "SETTLED", outcome: "PASS" }],
    [commitmentB.address, commitmentB],
  ]);

  let rpcUnavailable = false;
  const reader: Pick<PassProofChainReader, "getPolicyMeta" | "getCommitmentByAddress"> = {
    async getPolicyMeta(policyAddress) {
      if (rpcUnavailable) throw new Error("Simulated Devnet RPC outage");
      if (policyAddress !== cohort.cohortAddress) return null;
      return {
        cohortId: cohort.cohortId,
        rubricVersion: cohort.rubricVersion,
      };
    },
    async getCommitmentByAddress(address) {
      if (rpcUnavailable) throw new Error("Simulated Devnet RPC outage");
      return commitments.get(address) ?? null;
    },
  };

  const dependencies = {
    config,
    getAuthStore: () => authStore,
    getChainReader: () => reader,
  };

  return {
    walletA,
    walletB,
    cookieA: `lockin_session=${tokenA}`,
    cookieB: `lockin_session=${tokenB}`,
    commitmentA,
    commitmentB,
    setCommitmentB(next: OnChainCommitment) {
      commitments.set(commitmentB.address, next);
    },
    setRpcUnavailable(value: boolean) {
      rpcUnavailable = value;
    },
    async fetchLearningPath(cookie: string | null): Promise<ApiResponse<LearningPathResponse>> {
      return toApiResponse<LearningPathResponse>(
        await respondToLearningPath(cookie, dependencies),
      );
    },
    async fetchCourseLab(
      cookie: string | null,
      slug: string,
    ): Promise<ApiResponse<RestrictedTransactionLabPayload>> {
      return toApiResponse<RestrictedTransactionLabPayload>(
        await respondToCourseLab(cookie, slug, dependencies),
      );
    },
  };
}

test("B1-04 live integration: switching wallets, PASS refresh, direct URL gating, and 503 retry", async () => {
  const harness = await createLiveIntegrationHarness();

  // 1. Unauthenticated direct URL request returns 401 and never loads exercises.
  const unauthPath = mapLearningPathApiResponse(await harness.fetchLearningPath(null));
  assert.equal(unauthPath.kind, "unauthenticated");
  assert.equal(unauthPath.status, 401);
  const spoofedUnlocked = {
    kind: "ready" as const,
    status: 200 as const,
    path: LEARNING_PATH_FIXTURES.passedStep1,
  };
  const unauthLab = await loadRestrictedTransactionLab(
    "live",
    COURSE_2_SLUG,
    spoofedUnlocked,
    (slug) => harness.fetchCourseLab(null, slug),
  );
  assert.equal(unauthLab.ok, false);
  if (!unauthLab.ok) assert.equal(unauthLab.status, 401);

  // 2. Wallet A (SETTLED/PASS) unlocks path and receives server-served exercises.
  const pathA = mapLearningPathApiResponse(await harness.fetchLearningPath(harness.cookieA));
  assert.equal(pathA.kind, "ready");
  assert.equal(isCourse2Accessible(pathA), true);
  const labA = await loadRestrictedTransactionLab("live", COURSE_2_SLUG, pathA, (slug) =>
    harness.fetchCourseLab(harness.cookieA, slug),
  );
  assert.equal(labA.ok, true);
  if (labA.ok) {
    assert.equal(labA.payload.slug, COURSE_2_SLUG);
    assert.equal(labA.payload.exercises.length, SOLANA_TRANSACTION_LAB.exercises.length);
  }

  // 3. Switching to Wallet B (ACTIVE, not passed) locks path and server rejects direct lab load with 403.
  const pathB = mapLearningPathApiResponse(await harness.fetchLearningPath(harness.cookieB));
  assert.equal(pathB.kind, "ready");
  assert.equal(isCourse2Accessible(pathB), false);
  const directLabB = await loadRestrictedTransactionLab(
    "live",
    COURSE_2_SLUG,
    spoofedUnlocked,
    (slug) => harness.fetchCourseLab(harness.cookieB, slug),
  );
  assert.equal(directLabB.ok, false);
  if (!directLabB.ok) assert.equal(directLabB.status, 403);

  // 4. RPC outage returns 503 (never LOCKED) and retry succeeds once RPC recovers.
  harness.setRpcUnavailable(true);
  const outagePath = mapLearningPathApiResponse(await harness.fetchLearningPath(harness.cookieB));
  assert.equal(outagePath.kind, "unavailable");
  assert.equal(outagePath.status, 503);
  const outageLab = await loadRestrictedTransactionLab("live", COURSE_2_SLUG, pathA, (slug) =>
    harness.fetchCourseLab(harness.cookieA, slug),
  );
  assert.equal(outageLab.ok, false);
  if (!outageLab.ok) assert.equal(outageLab.status, 503);

  // 5. After RPC recovers and Wallet B transitions to FINAL/PASS, refresh unlocks lab.
  harness.setRpcUnavailable(false);
  harness.setCommitmentB({
    ...harness.commitmentB,
    state: "FINAL",
    outcome: "PASS",
  });
  const refreshedPathB = mapLearningPathApiResponse(
    await harness.fetchLearningPath(harness.cookieB),
  );
  assert.equal(refreshedPathB.kind, "ready");
  assert.equal(isCourse2Accessible(refreshedPathB), true);
  const refreshedLabB = await loadRestrictedTransactionLab(
    "live",
    COURSE_2_SLUG,
    refreshedPathB,
    (slug) => harness.fetchCourseLab(harness.cookieB, slug),
  );
  assert.equal(refreshedLabB.ok, true);
  if (refreshedLabB.ok) {
    assert.equal(refreshedLabB.payload.exercises.length, SOLANA_TRANSACTION_LAB.exercises.length);
  }

  // 6. Unknown lab slug maps cleanly to 404.
  const unknownLab = mapCourseLabApiResponse(
    await harness.fetchCourseLab(harness.cookieA, "non-existent-lab"),
  );
  assert.equal(unknownLab.ok, false);
  if (!unknownLab.ok) assert.equal(unknownLab.status, 404);
});

test("B1-04 live browser bundle excludes both server lab text and mock demo lab text", () => {
  const staticDir = fileURLToPath(new URL("../.next/static/", import.meta.url));
  if (!existsSync(staticDir)) return;

  const forbiddenSnippets = [SOLANA_TRANSACTION_LAB.summaryNote];
  if (process.env.NEXT_PUBLIC_LOCKIN_MODE !== "mock") {
    forbiddenSnippets.push(
      "Pick your confirmed Solana Foundations PASS or lock transaction signature on Devnet.",
      "Work through all three Devnet inspection tasks in order.",
    );
  }

  for (const name of readdirSync(staticDir, { encoding: "utf8", recursive: true })) {
    if (!name.endsWith(".js")) continue;
    const bundle = readFileSync(join(staticDir, name), "utf8");
    for (const snippet of forbiddenSnippets) {
      assert.equal(
        bundle.includes(snippet),
        false,
        `Live client bundle ${name} must not include restricted lab content`,
      );
    }
  }
});
