import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type { ApiResponse } from "../lib/client/api";
import type { components } from "../lib/generated/phase-a";
import { getScenario } from "../lib/policy";
import {
  CHALLENGE_SLUG,
  type ChallengeContentResponse,
  type ChallengeEligibilityResponse,
  deriveChallengeAccessFromScenario,
  loadChallengeContent,
  loadChallengeContentMock,
  mapChallengeEligibilityApiResponse,
} from "../lib/reputation-challenge";
import { MemoryAuthStore } from "../lib/server/auth";
import { hashSessionToken } from "../lib/server/crypto";
import { SOLANA_ESCROW_AUDIT_CHALLENGE } from "../lib/server/escrow-audit-challenge";
import type { ApprovedCohortCourseMapping } from "../lib/server/pass-proof";
import {
  respondToChallengeContent,
  respondToChallengeEligibility,
} from "../lib/server/reputation-service";
import type { OnChainCommitment } from "../lib/server/solana";
import {
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

const WEB_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

async function toApiResponse<T>(response: Response): Promise<ApiResponse<T>> {
  const payload = (await response.json()) as unknown;
  if (response.ok) return { ok: true, status: response.status, data: payload as T };
  return {
    ok: false,
    status: response.status,
    error: payload as components["schemas"]["Error"],
  };
}

test("B5-03 mock fixtures cover unauthenticated, 503, 0-PASS locked, 1-PASS duplicate locked, and 2-PASS qualified", async () => {
  const unauth = deriveChallengeAccessFromScenario(getScenario("unauthenticated"));
  assert.equal(unauth.kind, "unauthenticated");

  const outage = deriveChallengeAccessFromScenario(getScenario("chainUnavailable"));
  assert.equal(outage.kind, "unavailable");

  const zeroPass = deriveChallengeAccessFromScenario(getScenario("eligible"));
  assert.equal(zeroPass.kind, "ready");
  if (zeroPass.kind === "ready") {
    assert.equal(zeroPass.eligibility.eligible, false);
    assert.equal(zeroPass.eligibility.qualifiedCount, 0);
    assert.equal(zeroPass.eligibility.remainingRequired, 2);
  }

  const dupLocked = deriveChallengeAccessFromScenario(getScenario("settledPass"));
  assert.equal(dupLocked.kind, "ready");
  if (dupLocked.kind === "ready") {
    assert.equal(dupLocked.eligibility.eligible, false);
    assert.equal(dupLocked.eligibility.qualifiedCount, 1);
    assert.equal(dupLocked.eligibility.duplicateCompletionsExcluded, 1);
  }

  const qualified = deriveChallengeAccessFromScenario(getScenario("appealOverturned"));
  assert.equal(qualified.kind, "ready");
  if (qualified.kind === "ready") {
    assert.equal(qualified.eligibility.eligible, true);
    assert.equal(qualified.eligibility.qualifiedCount, 2);
    assert.equal(qualified.eligibility.remainingRequired, 0);
  }

  const lockedLoad = await loadChallengeContentMock(dupLocked);
  assert.equal(lockedLoad.ok, false);
  if (!lockedLoad.ok) assert.equal(lockedLoad.status, 403);

  const unlockedLoad = await loadChallengeContentMock(qualified);
  assert.equal(unlockedLoad.ok, true);
  if (unlockedLoad.ok) {
    assert.equal(unlockedLoad.payload.slug, CHALLENGE_SLUG);
    assert.equal(unlockedLoad.payload.tasks.length, 3);
  }
});

test("B5-03 live integration enforces server rules on direct challenge route for qualified vs unqualified wallets", async () => {
  const c1 = createTestCohortAndConfig();
  const c2 = createTestCohortAndConfig();
  const qualifiedWallet = createTestWallet();
  const lockedWallet = createTestWallet();

  const authStore = new MemoryAuthStore();
  const qToken = `q-${randomUUID()}`;
  const lToken = `l-${randomUUID()}`;
  const exp = new Date("2100-01-01T00:00:00Z");
  await authStore.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(qToken, c1.config.sessionSecret),
    wallet: qualifiedWallet.address,
    expiresAt: exp,
  });
  await authStore.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(lToken, c1.config.sessionSecret),
    wallet: lockedWallet.address,
    expiresAt: exp,
  });

  const approvedCohorts: ApprovedCohortCourseMapping[] = [
    {
      policyAddress: c1.cohort.cohortAddress,
      cohortId: c1.cohort.cohortId,
      courseId: "9e3e183e-c378-47c5-a189-24a546c2ebd1",
      courseTitle: "Solana Foundations",
      courseUrl: "/courses/solana-foundations",
    },
    {
      policyAddress: c2.cohort.cohortAddress,
      cohortId: c2.cohort.cohortId,
      courseId: "8f4b2b10-5c73-4f16-9d42-3a8e1b02c102",
      courseTitle: "Solana Transaction Lab",
      courseUrl: "/courses/solana-transaction-lab",
    },
  ];

  const qC1 = createActiveCommitment(c1.cohort, qualifiedWallet.address);
  const qC2 = createActiveCommitment(c2.cohort, qualifiedWallet.address);
  const lC1 = createActiveCommitment(c1.cohort, lockedWallet.address);

  const commitments = new Map<string, OnChainCommitment>([
    [qC1.address, { ...qC1, state: "SETTLED", outcome: "PASS", finalizedAt: qC1.lockedAt + 100 }],
    [qC2.address, { ...qC2, state: "FINAL", outcome: "PASS", finalizedAt: qC2.lockedAt + 200 }],
    [lC1.address, { ...lC1, state: "SETTLED", outcome: "PASS", finalizedAt: lC1.lockedAt + 100 }],
  ]);

  const dependencies = {
    config: c1.config,
    approvedCohorts,
    getAuthStore: () => authStore,
    getChainReader: () => ({
      async getPolicyMeta(policyAddress: string) {
        if (policyAddress === c1.cohort.cohortAddress) {
          return { cohortId: c1.cohort.cohortId, rubricVersion: c1.cohort.rubricVersion };
        }
        if (policyAddress === c2.cohort.cohortAddress) {
          return { cohortId: c2.cohort.cohortId, rubricVersion: c2.cohort.rubricVersion };
        }
        return null;
      },
      async getCommitmentByAddress(address: string) {
        return commitments.get(address) ?? null;
      },
    }),
  };

  // Qualified wallet gets 200 eligibility + 200 server challenge tasks.
  const qElig = mapChallengeEligibilityApiResponse(
    await toApiResponse<ChallengeEligibilityResponse>(
      await respondToChallengeEligibility(`lockin_session=${qToken}`, dependencies),
    ),
  );
  assert.equal(qElig.kind, "ready");
  if (qElig.kind === "ready") assert.equal(qElig.eligibility.eligible, true);

  const qContent = await loadChallengeContent("live", CHALLENGE_SLUG, qElig, async (slug) =>
    toApiResponse<ChallengeContentResponse>(
      await respondToChallengeContent(`lockin_session=${qToken}`, slug, dependencies),
    ),
  );
  assert.equal(qContent.ok, true);
  if (qContent.ok) {
    assert.equal(qContent.payload.tasks.length, SOLANA_ESCROW_AUDIT_CHALLENGE.tasks.length);
  }

  // Unqualified wallet (1 PASS) gets locked eligibility + 403 on direct route even with spoofed access.
  const lElig = mapChallengeEligibilityApiResponse(
    await toApiResponse<ChallengeEligibilityResponse>(
      await respondToChallengeEligibility(`lockin_session=${lToken}`, dependencies),
    ),
  );
  assert.equal(lElig.kind, "ready");
  if (lElig.kind === "ready") assert.equal(lElig.eligibility.eligible, false);

  const lDirect = await loadChallengeContent("live", CHALLENGE_SLUG, qElig, async (slug) =>
    toApiResponse<ChallengeContentResponse>(
      await respondToChallengeContent(`lockin_session=${lToken}`, slug, dependencies),
    ),
  );
  assert.equal(lDirect.ok, false);
  if (!lDirect.ok) assert.equal(lDirect.status, 403);
});

test("B5-03 live-mode boundary isolates mock challenge content from live builds", async (t) => {
  const prev = process.env.NEXT_PUBLIC_LOCKIN_MODE;
  t.after(() => {
    if (prev === undefined) delete process.env.NEXT_PUBLIC_LOCKIN_MODE;
    else process.env.NEXT_PUBLIC_LOCKIN_MODE = prev;
  });
  process.env.NEXT_PUBLIC_LOCKIN_MODE = "live";

  const qualified = deriveChallengeAccessFromScenario(getScenario("appealOverturned"));
  const res = await loadChallengeContentMock(qualified);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 503);

  const publicFiles = [
    "lib/reputation-challenge.ts",
    "app/challenges/page.tsx",
    "app/challenges/[slug]/page.tsx",
    "app/challenges/_components/challenge-eligibility-view.tsx",
    "app/challenges/_components/challenge-workspace.tsx",
  ];
  const staticMockImport =
    /^\s*import\s+[\s\S]*?from\s+["'][^"']*challenge-mock-content[^"']*["']/m;
  for (const rel of publicFiles) {
    const content = readFileSync(join(WEB_ROOT, rel), "utf8");
    assert.equal(
      staticMockImport.test(content),
      false,
      `${rel} must not statically import challenge-mock-content`,
    );
  }

  const staticDir = fileURLToPath(new URL("../.next/static/", import.meta.url));
  if (existsSync(staticDir) && prev !== "mock") {
    for (const name of readdirSync(staticDir, { encoding: "utf8", recursive: true })) {
      if (!name.endsWith(".js")) continue;
      const bundle = readFileSync(join(staticDir, name), "utf8");
      assert.equal(
        bundle.includes("Mock challenge workspace preview:"),
        false,
        `Live bundle ${name} must not contain mock challenge tasks`,
      );
    }
  }
});
