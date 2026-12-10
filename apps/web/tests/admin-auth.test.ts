import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest, NextResponse } from "next/server";
import {
  type AdminIdentity,
  type AdminRouteDeps,
  type AdminStore,
  requireAdmin,
  respondToAdminSessionCreate,
  respondToAdminSessionDelete,
} from "../lib/server/admin-auth";
import { MemoryRateLimitStore } from "../lib/server/http";
import { hashPartnerPassword } from "../lib/server/partner-console";

const origin = "https://protocol.example.test";
const teamPassword = "test-team-password";
const team = { id: "6c0011db-acce-4128-8bd7-563bed0fd52d", email: "team@example.test", roles: ["learn"] } satisfies AdminIdentity;

function setup() {
  const account = { ...team, credential_version: 1, password_hash: hashPartnerPassword(teamPassword) };
  const sessions = new Map<string, { version: number; expiresAt: Date }>();
  let enabled = true;
  const store: AdminStore = {
    async findEnabledAccount(email) {
      return enabled && email === account.email ? account : null;
    },
    async createSession(hash, current, expiresAt) {
      if (!enabled || current.credential_version !== account.credential_version) return false;
      sessions.set(hash, { version: current.credential_version, expiresAt });
      return true;
    },
    async findActiveSession(hash, now) {
      const session = sessions.get(hash);
      if (!enabled || !session || session.expiresAt <= now || session.version !== account.credential_version) return null;
      return team;
    },
    async revokeSession(hash) {
      sessions.delete(hash);
    },
  };
  const deps: AdminRouteDeps = {
    store, rateLimiter: new MemoryRateLimitStore(), protocolOrigin: origin, sessionSecret: "test-only-admin-secret",
  };
  return {
    deps,
    rotate: () => { account.credential_version++; },
    disable: () => { enabled = false; },
  };
}

function request(path: string, init: { method?: string; body?: object; cookie?: string; origin?: string } = {}) {
  const headers = new Headers({ origin: init.origin ?? origin });
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.body) headers.set("content-type", "application/json");
  return new NextRequest(`${origin}/v1/admin${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
}

function login(deps: AdminRouteDeps, email = " TEAM@example.test ", password = teamPassword) {
  return respondToAdminSessionCreate(request("/auth/session", { method: "POST", body: { email, password } }), deps);
}

async function cookieFor(deps: AdminRouteDeps) {
  const response = await login(deps);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), team);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  assert.match(cookie, /^lockin_admin_session=.+; HttpOnly; SameSite=Lax; Path=\/; Max-Age=28800; Secure$/);
  return cookie.split(";")[0];
}

test("a provisioned team account can sign in with only its assigned role", async () => {
  const { deps } = setup();
  const me = request("/me", { cookie: await cookieFor(deps) });
  assert.deepEqual(await requireAdmin(me, "learn", deps), team);
  const forbidden = await requireAdmin(me, "protocol", deps);
  assert.ok(forbidden instanceof NextResponse);
  assert.equal(forbidden.status, 403);
});

test("partner credentials cannot sign in to Admin and errors do not disclose accounts", async () => {
  const { deps } = setup();
  const wrong = await login(deps, team.email, "wrong-team-password");
  const missing = await login(deps, "partner@example.test");
  assert.equal(wrong.status, 401);
  assert.equal(missing.status, 401);
  assert.deepEqual(await wrong.json(), await missing.json());
});

test("only the admin cookie authorizes Admin requests", async () => {
  const { deps } = setup();
  const cookie = await cookieFor(deps);
  for (const name of ["lockin_partner_session", "lockin_session"]) {
    const result = await requireAdmin(request("/me", { cookie: cookie.replace("lockin_admin_session", name) }), undefined, deps);
    assert.ok(result instanceof NextResponse);
    assert.equal(result.status, 401);
  }
});

test("password rotation and disabling end active sessions", async () => {
  const fixture = setup();
  const rotatedCookie = await cookieFor(fixture.deps);
  fixture.rotate();
  const rotated = await requireAdmin(request("/me", { cookie: rotatedCookie }), undefined, fixture.deps);
  assert.ok(rotated instanceof NextResponse);
  assert.equal(rotated.status, 401);
  const disabledCookie = await cookieFor(fixture.deps);
  fixture.disable();
  const disabled = await requireAdmin(request("/me", { cookie: disabledCookie }), undefined, fixture.deps);
  assert.ok(disabled instanceof NextResponse);
  assert.equal(disabled.status, 401);
});

test("cross-origin requests cannot log out an admin and valid logout revokes the session", async () => {
  const { deps } = setup();
  const cookie = await cookieFor(deps);
  const logout = { method: "DELETE", cookie };
  assert.equal((await respondToAdminSessionDelete(request("/auth/session", { ...logout, origin: "https://other.example" }), deps)).status, 400);
  assert.deepEqual(await requireAdmin(request("/me", { cookie }), undefined, deps), team);
  assert.equal((await respondToAdminSessionDelete(request("/auth/session", logout), deps)).status, 204);
  const me = await requireAdmin(request("/me", { cookie }), undefined, deps);
  assert.ok(me instanceof NextResponse);
  assert.equal(me.status, 401);
});

test("admin login limits normalized emails and IPs before checking the password", async () => {
  const { deps } = setup();
  const used: string[] = [];
  deps.rateLimiter = {
    async hit(key) {
      used.push(key);
      return key.startsWith("admin:login:ip:");
    },
  };
  assert.equal((await login(deps)).status, 429);
  assert.equal((await login(deps, team.email)).status, 429);
  assert.match(used[0], /^admin:login:ip:/);
  assert.match(used[1], /^admin:login:email:[a-f0-9]{64}$/);
  assert.equal(used[1], used[3]);
});
