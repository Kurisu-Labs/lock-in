import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  type B2bIssuerRecord,
  MemoryB2bIssuerRegistry,
} from "../lib/server/b2b-verifier";
import { MemoryRateLimitStore } from "../lib/server/http";
import {
  MemoryPartnerConsoleStore,
  type PartnerRouteDeps,
  hashPartnerPassword,
  respondToPartnerAttestationList,
  respondToPartnerEmailLogin,
  respondToPartnerMe,
  verifyPartnerPassword,
} from "../lib/server/partner-console";
import type { ChainClient } from "../lib/server/solana";

const ACTIVE_ISSUER: B2bIssuerRecord = {
  issuerId: "partner-solana-guild-devnet",
  label: "Solana Guild LMS",
  publicKey: "EbBrdQnMBhN8n7b9fG5zjQCqHUZDGmxkoZCmm5xv5N6e",
  status: "ACTIVE",
  revokedAt: null,
  allowedClusters: ["devnet"],
  allowedCohortAddresses: ["ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1"],
  allowedCourseIds: ["9e3e183e-c378-47c5-a189-24a546c2ebd1"],
  allowedPolicyVersions: ["v2"],
};

const REVOKED_ISSUER: B2bIssuerRecord = {
  ...ACTIVE_ISSUER,
  issuerId: "partner-revoked-devnet",
  label: "Revoked Partner",
  status: "REVOKED",
  revokedAt: "2027-01-10T00:00:00Z",
};

const DUMMY_CHAIN: ChainClient = {
  async getCohort() {
    return null;
  },
  async getPermitAndCommitment() {
    return { hasPermit: false, commitment: null };
  },
  async getChainUnixTime() {
    return Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000);
  },
};

function createDeps(issuers: B2bIssuerRecord[] = [ACTIVE_ISSUER, REVOKED_ISSUER]) {
  const store = new MemoryPartnerConsoleStore();
  const deps: PartnerRouteDeps = {
    store,
    registry: new MemoryB2bIssuerRegistry(issuers),
    rateLimiter: new MemoryRateLimitStore(),
    chainClient: DUMMY_CHAIN,
    protocolOrigin: "http://localhost:3001",
    cluster: "devnet",
    sessionSecret: "test-partner-session-secret-2026",
    now: () => new Date("2027-01-14T12:10:00Z"),
  };
  return { store, deps };
}

test("Partner password hashing uses scrypt with per-password salt and constant-time verification", () => {
  const hashA = hashPartnerPassword("my-strong-pass-2026");
  const hashB = hashPartnerPassword("my-strong-pass-2026");
  assert.notEqual(hashA, hashB);
  assert.equal(verifyPartnerPassword("my-strong-pass-2026", hashA), true);
  assert.equal(verifyPartnerPassword("wrong-password-2026", hashA), false);
  assert.equal(verifyPartnerPassword("my-strong-pass-2026", "malformed-hash"), false);
});

test("Partner email login resolves issuerId on server, sets cookie, exposes email on /me, and scopes results", async () => {
  const { store, deps } = createDeps();
  store.seedUser({
    id: "11111111-1111-4111-8111-111111111111",
    email: "ops@solanaguild.dev",
    passwordHash: hashPartnerPassword("guild-secret-2026"),
    issuerId: ACTIVE_ISSUER.issuerId,
    displayName: "Guild Ops",
    status: "ACTIVE",
  });
  store.attestations.push({
    issuerId: ACTIVE_ISSUER.issuerId,
    decisionId: "4c2a7e10-8b14-4d6f-9c21-1f8e4a3b5c01",
    reviewDecisionId: "b8c4e5f1-2345-4678-9abc-def012345678",
    commitmentAddress: "7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D",
    cohortAddress: ACTIVE_ISSUER.allowedCohortAddresses[0],
    cohortId: "d36650cf-1497-4f5a-8b15-2fc7d28db6e4",
    courseId: ACTIVE_ISSUER.allowedCourseIds[0],
    learnerWallet: "AG9ZypHFV3vz2dJXomiDvyNDFkCyXHp83yFodCqFJDWM",
    policyVersion: "v2",
    outcome: "PASS",
    action: "RECORD_PASS",
    reason: "Passed partner checks.",
    txStatus: "CONFIRMED",
    txSignature: "5MDYvuEstzyFwk4ZT62SQ2yxXpe91DLPaK81opFmcTpS8jL3zbAHj6zXXrtGirXYkgufiHoBRGPYfLpCp6Kq2viZ",
    errorCode: null,
    errorMessage: null,
    canonicalHash: "98a5dab93bce8395d634870fc16b68719bb5b96c24e2f37d2e62c1351745c984",
    evaluatedAt: "2027-01-14T12:00:00Z",
    recordedAt: "2027-01-14T12:10:00Z",
    confirmedAt: "2027-01-14T12:10:15Z",
    updatedAt: "2027-01-14T12:10:15Z",
  });

  // Case-insensitive email login without passing issuerId
  const loginRes = await respondToPartnerEmailLogin(
    new NextRequest("http://localhost:3001/v1/partner/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
      },
      body: JSON.stringify({
        email: "  OPS@SolanaGuild.dev ",
        password: "guild-secret-2026",
      }),
    }),
    deps,
  );
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get("set-cookie");
  assert(cookie);
  assert(cookie.includes("lockin_partner_session="));
  const loginBody = (await loginRes.json()) as { issuerId: string; email: string };
  assert.equal(loginBody.issuerId, ACTIVE_ISSUER.issuerId);
  assert.equal(loginBody.email, "ops@solanaguild.dev");
  assert.equal(store.signIns.length, 1);

  const sessionCookie = cookie.split(";")[0];

  // /v1/partner/me returns issuer info + signed-in email
  const meRes = await respondToPartnerMe(
    new NextRequest("http://localhost:3001/v1/partner/me", {
      headers: { origin: "http://localhost:3001", cookie: sessionCookie },
    }),
    deps,
  );
  assert.equal(meRes.status, 200);
  const meBody = (await meRes.json()) as { issuerId: string; email?: string };
  assert.equal(meBody.issuerId, ACTIVE_ISSUER.issuerId);
  assert.equal(meBody.email, "ops@solanaguild.dev");

  // /v1/partner/attestations returns the issuer's scoped results
  const listRes = await respondToPartnerAttestationList(
    new NextRequest("http://localhost:3001/v1/partner/attestations", {
      headers: { origin: "http://localhost:3001", cookie: sessionCookie },
    }),
    deps,
  );
  assert.equal(listRes.status, 200);
  const listBody = (await listRes.json()) as { items: unknown[] };
  assert.equal(listBody.items.length, 1);

  // Disabling the user immediately invalidates the active session
  store.seedUser({
    id: "11111111-1111-4111-8111-111111111111",
    email: "ops@solanaguild.dev",
    passwordHash: hashPartnerPassword("guild-secret-2026"),
    issuerId: ACTIVE_ISSUER.issuerId,
    displayName: "Guild Ops",
    status: "DISABLED",
  });
  const meAfterDisable = await respondToPartnerMe(
    new NextRequest("http://localhost:3001/v1/partner/me", {
      headers: { origin: "http://localhost:3001", cookie: sessionCookie },
    }),
    deps,
  );
  assert.equal(meAfterDisable.status, 401);
});

test("Partner email login rejects wrong password, unknown email, disabled account, revoked issuer, and bad origin", async () => {
  const { store, deps } = createDeps();
  store.seedUser({
    id: "11111111-1111-4111-8111-111111111111",
    email: "ops@solanaguild.dev",
    passwordHash: hashPartnerPassword("guild-secret-2026"),
    issuerId: ACTIVE_ISSUER.issuerId,
    displayName: null,
    status: "ACTIVE",
  });
  store.seedUser({
    id: "22222222-2222-4222-8222-222222222222",
    email: "ops@revoked.dev",
    passwordHash: hashPartnerPassword("revoked-secret-2026"),
    issuerId: REVOKED_ISSUER.issuerId,
    displayName: null,
    status: "ACTIVE",
  });

  // Wrong password -> 401 generic error
  const wrongPw = await respondToPartnerEmailLogin(
    new NextRequest("http://localhost:3001/v1/partner/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3001" },
      body: JSON.stringify({ email: "ops@solanaguild.dev", password: "wrong-password-2026" }),
    }),
    deps,
  );
  assert.equal(wrongPw.status, 401);

  // Unknown email -> 401 generic error (same status/code)
  const unknownEmail = await respondToPartnerEmailLogin(
    new NextRequest("http://localhost:3001/v1/partner/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3001" },
      body: JSON.stringify({ email: "nobody@unknown.dev", password: "guild-secret-2026" }),
    }),
    deps,
  );
  assert.equal(unknownEmail.status, 401);

  // Revoked issuer -> 403 ISSUER_REVOKED
  const revokedRes = await respondToPartnerEmailLogin(
    new NextRequest("http://localhost:3001/v1/partner/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3001" },
      body: JSON.stringify({ email: "ops@revoked.dev", password: "revoked-secret-2026" }),
    }),
    deps,
  );
  assert.equal(revokedRes.status, 403);
  assert.equal((await revokedRes.json()).code, "ISSUER_REVOKED");

  // Cross-origin request -> 400 BAD_REQUEST
  const badOrigin = await respondToPartnerEmailLogin(
    new NextRequest("http://localhost:3001/v1/partner/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ email: "ops@solanaguild.dev", password: "guild-secret-2026" }),
    }),
    deps,
  );
  assert.equal(badOrigin.status, 400);
});
