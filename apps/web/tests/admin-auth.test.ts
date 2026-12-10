import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest, NextResponse } from "next/server";
import {
  type AdminRouteDeps,
  parseAdminWallets,
  requireAdmin,
  respondToAdminChallenge,
  respondToAdminSessionCreate,
  respondToAdminSessionDelete,
} from "../lib/server/admin-auth";
import {
  MemoryAuthStore,
  createWalletSessionFromChallenge,
  issueWalletChallenge,
  resolveWalletSession,
} from "../lib/server/auth";
import { MemoryRateLimitStore } from "../lib/server/http";
import { createTestWallet } from "./helpers";

const ORIGIN = "https://protocol.example.test";

function setup() {
  const wallet = createTestWallet();
  const deps: AdminRouteDeps = {
    store: new MemoryAuthStore(),
    rateLimiter: new MemoryRateLimitStore(),
    protocolOrigin: ORIGIN,
    cluster: "devnet",
    sessionSecret: "test-only-secret",
    challengeTtlSeconds: 300,
    wallets: parseAdminWallets(JSON.stringify({ [wallet.address]: ["learn"] })),
  };
  return { wallet, deps };
}

function request(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { origin: init.origin ?? ORIGIN };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return new NextRequest(`${ORIGIN}/v1/admin${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

function challengeRequest(wallet: string, origin?: string) {
  return request("/auth/challenge", { method: "POST", body: { wallet }, origin });
}

function sessionRequest(body: { challengeId: string; signature: string }) {
  return request("/auth/session", { method: "POST", body });
}

async function signIn({ wallet, deps }: ReturnType<typeof setup>) {
  const challenge = await respondToAdminChallenge(challengeRequest(wallet.address), deps);
  assert.equal(challenge.status, 201);
  const { challengeId, message } = await challenge.json();
  assert.match(message, /Domain: lock-in\.admin\.console\.v1/);
  const session = await respondToAdminSessionCreate(
    sessionRequest({ challengeId, signature: wallet.signMessageBase64(message) }),
    deps,
  );
  assert.equal(session.status, 200);
  assert.deepEqual(await session.json(), { wallet: wallet.address, roles: ["learn"] });
  const cookie = session.headers.get("set-cookie");
  assert.match(cookie ?? "", /^lockin_admin_session=/);
  assert.match(cookie ?? "", /HttpOnly; SameSite=Lax; Path=\/; Max-Age=28800; Secure/);
  return cookie?.split(";")[0];
}

test("a configured wallet can sign in and access only its assigned admin role", async () => {
  const fixture = setup();
  const cookie = await signIn(fixture);
  const me = request("/me", { cookie });
  assert.deepEqual(await requireAdmin(me, "learn", fixture.deps), {
    wallet: fixture.wallet.address,
    roles: ["learn"],
  });
  const result = await requireAdmin(me, "protocol", fixture.deps);
  assert.ok(result instanceof NextResponse);
  assert.equal(result.status, 403);
});

test("the allowlist fails closed and a removed wallet loses access to its existing admin session", async () => {
  const fixture = setup();
  const cookie = await signIn(fixture);
  const badConfig = JSON.stringify({ [fixture.wallet.address]: ["learn"], invalid: ["protocol"] });
  const revoked = { ...fixture.deps, wallets: parseAdminWallets(badConfig) };
  assert.equal((await respondToAdminChallenge(challengeRequest(fixture.wallet.address), revoked)).status, 403);
  const result = await requireAdmin(request("/me", { cookie }), undefined, revoked);
  assert.ok(result instanceof NextResponse);
  assert.equal(result.status, 401);
  const restored = await requireAdmin(request("/me", { cookie }), undefined, fixture.deps);
  assert.ok(restored instanceof NextResponse);
  assert.equal(restored.status, 401);
});

test("learner and admin session tokens cannot cross cookie boundaries", async () => {
  const fixture = setup();
  const { wallet, deps } = fixture;
  const options = { ...deps, origin: ORIGIN, ttlSeconds: 300, sessionTtlSeconds: 3600 };
  const challenge = await issueWalletChallenge(deps.store, { wallet: wallet.address }, options);
  assert.ok(challenge.ok);
  const session = await createWalletSessionFromChallenge(deps.store, {
    challengeId: challenge.data.challengeId,
    signature: wallet.signMessageBase64(challenge.data.message),
  }, options);
  assert.ok(session.ok);
  const learnerCookie = session.headers?.["Set-Cookie"].split(";")[0];
  assert.ok(learnerCookie);
  for (const cookie of [
    learnerCookie,
    learnerCookie.replace("lockin_session=", "lockin_admin_session="),
    learnerCookie.replace("lockin_session=", "lockin_partner_session="),
  ]) {
    const result = await requireAdmin(request("/me", { cookie }), undefined, deps);
    assert.ok(result instanceof NextResponse);
    assert.equal(result.status, 401);
  }

  const adminCookie = await signIn(fixture);
  assert.ok(adminCookie);
  assert.equal(
    await resolveWalletSession(deps.store, adminCookie.replace("lockin_admin_session=", "lockin_session="), deps.sessionSecret),
    null,
  );
});

test("learner and admin challenge signatures are confined to their own sign-in flows", async () => {
  const { wallet, deps } = setup();
  const options = { ...deps, origin: ORIGIN, ttlSeconds: 300, sessionTtlSeconds: 3600 };
  const learnerChallenge = await issueWalletChallenge(deps.store, { wallet: wallet.address }, options);
  assert.ok(learnerChallenge.ok);
  const adminResult = await respondToAdminSessionCreate(sessionRequest({
    challengeId: learnerChallenge.data.challengeId,
    signature: wallet.signMessageBase64(learnerChallenge.data.message),
  }), deps);
  assert.equal(adminResult.status, 401);

  const adminChallenge = await respondToAdminChallenge(challengeRequest(wallet.address), deps);
  assert.equal(adminChallenge.status, 201);
  const { challengeId, message } = await adminChallenge.json();
  const learnerResult = await createWalletSessionFromChallenge(deps.store, {
    challengeId,
    signature: wallet.signMessageBase64(message),
  }, options);
  assert.equal(learnerResult.ok, false);
});

test("an invalid origin cannot use or revoke the admin session, and sign-out revokes it", async () => {
  const fixture = setup();
  const { wallet, deps } = fixture;
  const cookie = await signIn(fixture);
  const origin = "https://learn.example.test";
  assert.equal((await respondToAdminChallenge(challengeRequest(wallet.address, origin), deps)).status, 400);
  const wrongOrigin = await requireAdmin(request("/me", { cookie, origin }), undefined, deps);
  assert.ok(wrongOrigin instanceof NextResponse);
  assert.equal(wrongOrigin.status, 400);
  assert.equal((await respondToAdminSessionDelete(request("/auth/session", { method: "DELETE", cookie, origin }), deps)).status, 400);
  const current = await requireAdmin(request("/me", { cookie }), undefined, deps);
  assert.ok(!(current instanceof NextResponse));

  const logout = await respondToAdminSessionDelete(request("/auth/session", { method: "DELETE", cookie }), deps);
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0/);
  const signedOut = await requireAdmin(request("/me", { cookie }), undefined, deps);
  assert.ok(signedOut instanceof NextResponse);
  assert.equal(signedOut.status, 401);
});

test("both admin sign-in operations use independent IP rate limits", async () => {
  const { wallet, deps } = setup();
  const allowedAttempts = 20;
  for (let attempt = 0; attempt < allowedAttempts; attempt += 1) {
    assert.equal((await respondToAdminChallenge(challengeRequest(wallet.address), deps)).status, 201);
  }
  assert.equal((await respondToAdminChallenge(challengeRequest(wallet.address), deps)).status, 429);

  for (let attempt = 0; attempt < allowedAttempts; attempt += 1) {
    assert.equal((await respondToAdminSessionCreate(request("/auth/session", { method: "POST", body: {} }), deps)).status, 400);
  }
  assert.equal((await respondToAdminSessionCreate(request("/auth/session", { method: "POST", body: {} }), deps)).status, 429);
});
