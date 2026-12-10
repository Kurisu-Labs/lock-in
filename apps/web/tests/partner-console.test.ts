import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import type { B2bAttestationStatusResponse } from "../lib/b2b/attestation";
import { type B2bIssuerRecord, MemoryB2bIssuerRegistry } from "../lib/server/b2b-verifier";
import { MemoryRateLimitStore } from "../lib/server/http";
import {
  MemoryPartnerConsoleStore,
  PARTNER_SESSION_COOKIE_NAME,
  type PartnerRouteDeps,
  decodePartnerCursor,
  encodePartnerCursor,
  respondToPartnerAttestationDetail,
  respondToPartnerAttestationList,
  respondToPartnerChallenge,
  respondToPartnerMe,
  respondToPartnerSessionCreate,
  respondToPartnerSessionDelete,
} from "../lib/server/partner-console";
import {
  FakeChainClient,
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

const ORIGIN = "http://localhost:3001";
const NOW = new Date("2027-01-14T12:00:00Z");

function issuer(
  issuerId: string,
  consoleKey: string,
  overrides: Partial<B2bIssuerRecord> = {},
): B2bIssuerRecord {
  return {
    issuerId,
    label: issuerId,
    publicKey: createTestWallet().address,
    status: "ACTIVE",
    revokedAt: null,
    allowedClusters: ["devnet"],
    allowedCohortAddresses: [],
    allowedCourseIds: [],
    allowedPolicyVersions: ["v2"],
    consoleKeys: [consoleKey],
    ...overrides,
  };
}

function attestation(
  issuerId: string,
  overrides: Partial<B2bAttestationStatusResponse> = {},
): B2bAttestationStatusResponse {
  return {
    issuerId,
    decisionId: randomUUID(),
    reviewDecisionId: randomUUID(),
    commitmentAddress: createTestWallet().address,
    cohortAddress: createTestWallet().address,
    cohortId: randomUUID(),
    courseId: randomUUID(),
    learnerWallet: createTestWallet().address,
    policyVersion: "v2",
    outcome: "PASS",
    action: "RECORD_PASS",
    reason: "Completed the partner course.",
    txStatus: "PENDING",
    txSignature: null,
    errorCode: null,
    errorMessage: null,
    canonicalHash: "a".repeat(64),
    evaluatedAt: "2027-01-14T11:00:00Z",
    recordedAt: "2027-01-14T11:05:00Z",
    confirmedAt: null,
    updatedAt: "2027-01-14T11:05:00Z",
    ...overrides,
  };
}

function setup() {
  const keyA = createTestWallet();
  const keyB = createTestWallet();
  const registryRecords = [issuer("partner-a", keyA.address), issuer("partner-b", keyB.address)];
  const registry = new MemoryB2bIssuerRegistry(registryRecords);
  const store = new MemoryPartnerConsoleStore();
  const { cohort } = createTestCohortAndConfig();
  const chainClient = new FakeChainClient(cohort, Math.floor(NOW.getTime() / 1000));
  const deps: PartnerRouteDeps = {
    store,
    registry,
    rateLimiter: new MemoryRateLimitStore(),
    chainClient,
    protocolOrigin: ORIGIN,
    cluster: "devnet",
    sessionSecret: "test-secret",
    now: () => NOW,
  };
  return { keyA, keyB, registryRecords, registry, store, chainClient, cohort, deps };
}

function request(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { origin: init.origin ?? ORIGIN };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

async function signIn(
  deps: PartnerRouteDeps,
  issuerId: string,
  key: ReturnType<typeof createTestWallet>,
): Promise<string> {
  const challengeRes = await respondToPartnerChallenge(
    request("/v1/partner/auth/challenge", {
      method: "POST",
      body: { issuerId, publicKey: key.address },
    }),
    deps,
  );
  assert.equal(challengeRes.status, 201);
  const challenge = (await challengeRes.json()) as { challengeId: string; message: string };
  assertMatchesOpenApiSchema("PartnerChallenge", challenge);
  assert.match(challenge.message, /Domain: lock-in\.partner\.console\.v1/);
  assert.match(challenge.message, new RegExp(`Issuer: ${issuerId}`));

  const sessionRes = await respondToPartnerSessionCreate(
    request("/v1/partner/auth/session", {
      method: "POST",
      body: { challengeId: challenge.challengeId, signature: key.signMessageBase64(challenge.message) },
    }),
    deps,
  );
  assert.equal(sessionRes.status, 200);
  const setCookie = sessionRes.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Max-Age=28800/);
  const token = setCookie.split(";")[0];
  assert.ok(token.startsWith(`${PARTNER_SESSION_COOKIE_NAME}=`));
  return token;
}

describe("partner console sign-in", () => {
  it("signs in with a registered console key and records an audit entry", async () => {
    const { deps, keyA, store } = setup();
    const cookie = await signIn(deps, "partner-a", keyA);
    const me = await respondToPartnerMe(request("/v1/partner/me", { cookie }), deps);
    assert.equal(me.status, 200);
    const body = await me.json();
    assertMatchesOpenApiSchema("PartnerMe", body);
    assert.equal(body.issuerId, "partner-a");
    assert.equal(store.signIns.length, 1);
    assert.equal(store.signIns[0].issuerId, "partner-a");
    assert.notEqual(store.signIns[0].ipHash, "local");
  });

  it("rejects the attestation signing key, another issuer's key, and revoked issuers", async () => {
    const { deps, keyB, registryRecords } = setup();
    const attestationKey = registryRecords[0].publicKey;
    const wrongKey = await respondToPartnerChallenge(
      request("/v1/partner/auth/challenge", {
        method: "POST",
        body: { issuerId: "partner-a", publicKey: attestationKey },
      }),
      deps,
    );
    assert.equal(wrongKey.status, 403);

    const crossIssuer = await respondToPartnerChallenge(
      request("/v1/partner/auth/challenge", {
        method: "POST",
        body: { issuerId: "partner-a", publicKey: keyB.address },
      }),
      deps,
    );
    assert.equal(crossIssuer.status, 403);

    const revokedDeps = {
      ...deps,
      registry: new MemoryB2bIssuerRegistry([
        { ...registryRecords[1], status: "REVOKED" as const },
      ]),
    };
    const revoked = await respondToPartnerChallenge(
      request("/v1/partner/auth/challenge", {
        method: "POST",
        body: { issuerId: "partner-b", publicKey: keyB.address },
      }),
      revokedDeps,
    );
    assert.equal(revoked.status, 403);
    assert.equal((await revoked.json()).code, "ISSUER_REVOKED");

    const unknown = await respondToPartnerChallenge(
      request("/v1/partner/auth/challenge", {
        method: "POST",
        body: { issuerId: "partner-z", publicKey: keyB.address },
      }),
      deps,
    );
    assert.equal((await unknown.json()).code, "ISSUER_NOT_REGISTERED");
  });

  it("never accepts the attestation signing key as a console key", async () => {
    const { deps, registryRecords } = setup();
    const attestationKey = createTestWallet();
    const misconfigured = {
      ...registryRecords[0],
      publicKey: attestationKey.address,
      consoleKeys: [attestationKey.address],
    };
    const misconfiguredDeps = { ...deps, registry: new MemoryB2bIssuerRegistry([misconfigured]) };
    const res = await respondToPartnerChallenge(
      request("/v1/partner/auth/challenge", {
        method: "POST",
        body: { issuerId: "partner-a", publicKey: attestationKey.address },
      }),
      misconfiguredDeps,
    );
    assert.equal(res.status, 403);
    assert.match((await res.json()).message, /attestation signing key/);

    // A session created before the key was reused as the attestation key also ends.
    const consoleKey = createTestWallet();
    const okDeps = {
      ...deps,
      registry: new MemoryB2bIssuerRegistry([{ ...registryRecords[0], consoleKeys: [consoleKey.address] }]),
    };
    const cookie = await signIn(okDeps, "partner-a", consoleKey);
    const rotatedDeps = {
      ...deps,
      registry: new MemoryB2bIssuerRegistry([
        { ...registryRecords[0], publicKey: consoleKey.address, consoleKeys: [consoleKey.address] },
      ]),
    };
    const me = await respondToPartnerMe(request("/v1/partner/me", { cookie }), rotatedDeps);
    assert.equal(me.status, 401);
  });

  it("rejects a reused challenge, a bad signature, and a foreign origin", async () => {
    const { deps, keyA, keyB } = setup();
    const res = await respondToPartnerChallenge(
      request("/v1/partner/auth/challenge", {
        method: "POST",
        body: { issuerId: "partner-a", publicKey: keyA.address },
      }),
      deps,
    );
    const challenge = (await res.json()) as { challengeId: string; message: string };

    const badSig = await respondToPartnerSessionCreate(
      request("/v1/partner/auth/session", {
        method: "POST",
        body: { challengeId: challenge.challengeId, signature: keyB.signMessageBase64(challenge.message) },
      }),
      deps,
    );
    assert.equal(badSig.status, 401);

    const reused = await respondToPartnerSessionCreate(
      request("/v1/partner/auth/session", {
        method: "POST",
        body: { challengeId: challenge.challengeId, signature: keyA.signMessageBase64(challenge.message) },
      }),
      deps,
    );
    assert.equal(reused.status, 401);

    const foreign = await respondToPartnerChallenge(
      request("/v1/partner/auth/challenge", {
        method: "POST",
        origin: "https://evil.example",
        body: { issuerId: "partner-a", publicKey: keyA.address },
      }),
      deps,
    );
    assert.equal(foreign.status, 400);
  });

  it("ends the session when the issuer is revoked or the console key is removed", async () => {
    const { deps, keyA, registryRecords } = setup();
    const cookie = await signIn(deps, "partner-a", keyA);

    const revokedDeps = {
      ...deps,
      registry: new MemoryB2bIssuerRegistry([
        { ...registryRecords[0], status: "REVOKED" as const },
      ]),
    };
    const afterRevoke = await respondToPartnerMe(request("/v1/partner/me", { cookie }), revokedDeps);
    assert.equal(afterRevoke.status, 401);
    // The session stays revoked even if the registry is restored.
    const afterRestore = await respondToPartnerMe(request("/v1/partner/me", { cookie }), deps);
    assert.equal(afterRestore.status, 401);

    const cookie2 = await signIn(deps, "partner-a", keyA);
    const keyRemovedDeps = {
      ...deps,
      registry: new MemoryB2bIssuerRegistry([{ ...registryRecords[0], consoleKeys: [] }]),
    };
    const afterKeyRemoval = await respondToPartnerMe(
      request("/v1/partner/me", { cookie: cookie2 }),
      keyRemovedDeps,
    );
    assert.equal(afterKeyRemoval.status, 401);
  });

  it("signs out and rejects the old cookie", async () => {
    const { deps, keyA } = setup();
    const cookie = await signIn(deps, "partner-a", keyA);
    const out = await respondToPartnerSessionDelete(
      request("/v1/partner/auth/session", { method: "DELETE", cookie }),
      deps,
    );
    assert.equal(out.status, 204);
    assert.match(out.headers.get("set-cookie") ?? "", /Max-Age=0/);
    const me = await respondToPartnerMe(request("/v1/partner/me", { cookie }), deps);
    assert.equal(me.status, 401);
  });

  it("rate limits challenges per issuer", async () => {
    const { deps, keyA } = setup();
    let last = 0;
    for (let i = 0; i < 21; i += 1) {
      const res = await respondToPartnerChallenge(
        request("/v1/partner/auth/challenge", {
          method: "POST",
          body: { issuerId: "partner-a", publicKey: keyA.address },
        }),
        deps,
      );
      last = res.status;
    }
    assert.equal(last, 429);
  });
});

describe("partner console results", () => {
  it("lists only the signed-in issuer's results and hides other issuers' details", async () => {
    const { deps, keyA, store } = setup();
    const own = attestation("partner-a");
    const other = attestation("partner-b");
    store.attestations.push(own, other);
    const cookie = await signIn(deps, "partner-a", keyA);

    const list = await respondToPartnerAttestationList(
      request("/v1/partner/attestations", { cookie }),
      deps,
    );
    assert.equal(list.status, 200);
    const body = await list.json();
    assertMatchesOpenApiSchema("PartnerAttestationList", body);
    assert.deepEqual(
      body.items.map((item: { decisionId: string }) => item.decisionId),
      [own.decisionId],
    );
    assert.equal(body.counts.all, 1);

    const foreign = await respondToPartnerAttestationDetail(
      request(`/v1/partner/attestations/${other.decisionId}`, { cookie }),
      other.decisionId,
      deps,
    );
    assert.equal(foreign.status, 404);
  });

  it("requires a session", async () => {
    const { deps } = setup();
    const res = await respondToPartnerAttestationList(request("/v1/partner/attestations"), deps);
    assert.equal(res.status, 401);
  });

  it("paginates with a keyset cursor and filters by status with counts", async () => {
    const { deps, keyA, store } = setup();
    for (let i = 0; i < 5; i += 1) {
      store.attestations.push(
        attestation("partner-a", {
          recordedAt: `2027-01-14T11:0${i}:00Z`,
          txStatus: i % 2 === 0 ? "CONFIRMED" : "PENDING",
          txSignature: i % 2 === 0 ? "sig" : null,
        }),
      );
    }
    const cookie = await signIn(deps, "partner-a", keyA);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const path: string = `/v1/partner/attestations?limit=2${cursor ? `&cursor=${cursor}` : ""}`;
      const res = await respondToPartnerAttestationList(request(path, { cookie }), deps);
      assert.equal(res.status, 200);
      const page = (await res.json()) as {
        items: { recordedAt: string }[];
        nextCursor: string | null;
      };
      seen.push(...page.items.map((item) => item.recordedAt));
      cursor = page.nextCursor;
    } while (cursor);
    assert.deepEqual(seen, [
      "2027-01-14T11:04:00Z",
      "2027-01-14T11:03:00Z",
      "2027-01-14T11:02:00Z",
      "2027-01-14T11:01:00Z",
      "2027-01-14T11:00:00Z",
    ]);

    const filtered = await respondToPartnerAttestationList(
      request("/v1/partner/attestations?status=PENDING", { cookie }),
      deps,
    );
    const body = await filtered.json();
    assert.equal(body.items.length, 2);
    assert.deepEqual(body.counts, { all: 5, PENDING: 2, CONFIRMED: 3, FAILED: 0 });

    for (const bad of ["status=DONE", "limit=0", "limit=101", "cursor=***", "other=1"]) {
      const res = await respondToPartnerAttestationList(
        request(`/v1/partner/attestations?${bad}`, { cookie }),
        deps,
      );
      assert.equal(res.status, 400, bad);
    }
  });

  it("round-trips cursors with microsecond timestamps", () => {
    const cursor = { createdAt: "2027-01-14T11:00:00.123456Z", decisionId: randomUUID() };
    assert.deepEqual(decodePartnerCursor(encodePartnerCursor(cursor)), cursor);
    assert.equal(decodePartnerCursor("bm9wZQ"), null);
  });

  it("returns the commitment with funds and Explorer links, and 503 when the chain is down", async () => {
    const { deps, keyA, store, chainClient, cohort } = setup();
    const learner = createTestWallet().address;
    const commitment = {
      ...createActiveCommitment(cohort, learner),
      state: "SETTLED" as const,
      outcome: "PASS" as const,
      funds: { refund: cohort.principal, slash: BigInt(0) },
      finalizedAt: Math.floor(NOW.getTime() / 1000) - 60,
      settledAt: Math.floor(NOW.getTime() / 1000),
    };
    chainClient.commitments.set(learner, commitment);
    const own = attestation("partner-a", {
      learnerWallet: learner,
      commitmentAddress: commitment.address,
      cohortAddress: cohort.cohortAddress,
      txStatus: "CONFIRMED",
      txSignature: "5WkLaaX7uCWgSrZV2yh66uJGNXQdazuJJH9HxFiadjPXf7UjfyYaE327VBXsiKkMEBHsgqa8oH1J3pp2fEkL1vw3",
      confirmedAt: "2027-01-14T11:06:00Z",
    });
    store.attestations.push(own);
    const cookie = await signIn(deps, "partner-a", keyA);

    const res = await respondToPartnerAttestationDetail(
      request(`/v1/partner/attestations/${own.decisionId}`, { cookie }),
      own.decisionId,
      deps,
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assertMatchesOpenApiSchema("PartnerAttestationDetail", body);
    assert.equal(body.commitment.state, "SETTLED");
    assert.equal(body.commitment.funds.refund, cohort.principal.toString());
    assert.equal(body.commitment.fixedReward, null);
    assert.match(body.commitment.explorer.decisionTx, /^https:\/\/explorer\.solana\.com\/tx\/5WkL/);

    chainClient.failRpc = true;
    const down = await respondToPartnerAttestationDetail(
      request(`/v1/partner/attestations/${own.decisionId}`, { cookie }),
      own.decisionId,
      deps,
    );
    assert.equal(down.status, 503);
    assert.equal((await down.json()).code, "TEMPORARILY_UNAVAILABLE");
  });

  it("maps the fixed bonus to RESERVED, PAID, or RELEASED like Learn", async () => {
    const { deps, keyA, store, chainClient, cohort } = setup();
    const cookie = await signIn(deps, "partner-a", keyA);
    const nowSec = Math.floor(NOW.getTime() / 1000);
    const receipts = new Map<string, { amount: bigint; settledAt: number | null }>();
    Object.assign(chainClient, {
      getFixedRewardReceipt: async (address: string) => receipts.get(address) ?? null,
    });

    async function detailFor(
      state: "ACTIVE" | "FINAL" | "SETTLED",
      outcome: "PASS" | "FAIL" | "CANCELLED" | null,
      settledReceipt: boolean,
    ) {
      const learner = createTestWallet().address;
      const commitment = {
        ...createActiveCommitment(cohort, learner),
        state,
        outcome,
        settledAt: state === "SETTLED" ? nowSec : null,
      };
      chainClient.commitments.set(learner, commitment);
      receipts.set(commitment.address, {
        amount: cohort.principal / BigInt(10),
        settledAt: settledReceipt ? nowSec : null,
      });
      const row = attestation("partner-a", {
        learnerWallet: learner,
        commitmentAddress: commitment.address,
        cohortAddress: cohort.cohortAddress,
      });
      store.attestations.push(row);
      return respondToPartnerAttestationDetail(
        request(`/v1/partner/attestations/${row.decisionId}`, { cookie }),
        row.decisionId,
        deps,
      );
    }

    const expectations = [
      { state: "ACTIVE", outcome: null, settled: false, status: "RESERVED" },
      { state: "SETTLED", outcome: "PASS", settled: true, status: "PAID" },
      { state: "SETTLED", outcome: "FAIL", settled: true, status: "RELEASED" },
      { state: "SETTLED", outcome: "CANCELLED", settled: true, status: "RELEASED" },
    ] as const;
    for (const expected of expectations) {
      const res = await detailFor(expected.state, expected.outcome, expected.settled);
      assert.equal(res.status, 200, expected.status);
      const body = await res.json();
      assertMatchesOpenApiSchema("PartnerAttestationDetail", body);
      assert.equal(body.commitment.fixedReward.status, expected.status);
    }

    // A settled receipt on a commitment that is not settled is inconsistent chain data.
    const inconsistent = await detailFor("FINAL", "PASS", true);
    assert.equal(inconsistent.status, 503);
  });
});
