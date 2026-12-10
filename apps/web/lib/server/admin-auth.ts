import { createHmac } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { getServerConfig } from "./config";
import { generateSessionToken } from "./crypto";
import { type Queryable, getDbPool } from "./db";
import {
  PostgresRateLimitStore,
  type RateLimitStore,
  apiError,
  apiJson,
  getClientIp,
  verifyBrowserOrigin,
} from "./http";
import { getProtocolOrigin, hashPartnerPassword, normalizePartnerEmail, verifyPartnerPassword } from "./partner-console";

const ADMIN_COOKIE = "lockin_admin_session";
const ADMIN_DOMAIN = "lock-in.admin.console.email.v1";
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const DUMMY_PASSWORD_HASH = hashPartnerPassword("lock-in-admin-dummy-password");

export type AdminRole = "learn" | "protocol";

export interface AdminIdentity {
  id: string;
  email: string;
  roles: AdminRole[];
}

interface AdminAccount extends AdminIdentity {
  password_hash: string;
  credential_version: number;
}

export interface AdminStore {
  findEnabledAccount(email: string): Promise<AdminAccount | null>;
  createSession(hash: string, account: AdminAccount, expiresAt: Date): Promise<boolean>;
  findActiveSession(hash: string, now: Date): Promise<AdminIdentity | null>;
  revokeSession(hash: string): Promise<void>;
}

class PostgresAdminStore implements AdminStore {
  constructor(private readonly db: Queryable) {}

  async findEnabledAccount(email: string) {
    const result = await this.db.query<AdminAccount>(`
      SELECT id, email, roles, password_hash, credential_version
      FROM public.admin_users WHERE email = $1 AND enabled
    `, [email]);
    return result.rows[0] ?? null;
  }

  async createSession(hash: string, account: AdminAccount, expiresAt: Date) {
    const result = await this.db.query(`
      INSERT INTO public.admin_sessions (token_hash, user_id, credential_version, expires_at)
      SELECT $1, id, credential_version, $4
      FROM public.admin_users WHERE id = $2 AND credential_version = $3 AND enabled
    `, [hash, account.id, account.credential_version, expiresAt]);
    return result.rowCount === 1;
  }

  async findActiveSession(hash: string, now: Date) {
    const result = await this.db.query<AdminIdentity>(`
      SELECT u.id, u.email, u.roles
      FROM public.admin_sessions AS s
      JOIN public.admin_users AS u ON u.id = s.user_id AND u.credential_version = s.credential_version
      WHERE s.token_hash = $1 AND s.expires_at > $2 AND s.revoked_at IS NULL AND u.enabled
    `, [hash, now]);
    return result.rows[0] ?? null;
  }

  async revokeSession(hash: string) {
    await this.db.query(`
      UPDATE public.admin_sessions SET revoked_at = NOW()
      WHERE token_hash = $1 AND revoked_at IS NULL
    `, [hash]);
  }
}

export interface AdminRouteDeps {
  store: AdminStore;
  rateLimiter: RateLimitStore;
  protocolOrigin: string;
  sessionSecret: string;
}

function loadDeps(injected?: AdminRouteDeps): AdminRouteDeps | null {
  if (injected) return injected;
  try {
    const config = getServerConfig();
    if (!config.databaseUrl || !config.sessionSecret) return null;
    const pool = getDbPool();
    return {
      store: new PostgresAdminStore(pool),
      rateLimiter: new PostgresRateLimitStore(pool),
      protocolOrigin: getProtocolOrigin(),
      sessionSecret: config.sessionSecret,
    };
  } catch {
    return null;
  }
}

function unavailable() {
  return apiError(503, "TEMPORARILY_UNAVAILABLE", "Admin authentication is temporarily unavailable.");
}

function invalidSignIn() {
  return apiError(401, "UNAUTHENTICATED", "Invalid email or password.");
}

function hashValue(value: string, kind: "session" | "email", deps: AdminRouteDeps): string {
  return createHmac("sha256", deps.sessionSecret)
    .update(JSON.stringify([ADMIN_DOMAIN, deps.protocolOrigin, kind, value]), "utf8")
    .digest("hex");
}

function sessionHash(request: NextRequest, deps: AdminRouteDeps): string | null {
  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  return token ? hashValue(token, "session", deps) : null;
}

function sessionCookie(token: string, maxAge: number, origin: string): string {
  const parts = [
    `${ADMIN_COOKIE}=${token}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAge}`,
  ];
  if (origin.startsWith("https://")) parts.push("Secure");
  return parts.join("; ");
}

export async function respondToAdminSessionCreate(request: NextRequest, injected?: AdminRouteDeps) {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  const origin = verifyBrowserOrigin(request.headers, deps.protocolOrigin);
  if (!origin.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Object.keys(body).length !== 2 || !("email" in body) || !("password" in body)) {
    return apiError(400, "BAD_REQUEST", "Provide an email address and password.");
  }
  const email = normalizePartnerEmail(body.email);
  const password = body.password;
  if (!email || typeof password !== "string" || password.length < 12 || password.length > 128) {
    return apiError(400, "BAD_REQUEST", "Provide a valid email address and password.");
  }

  try {
    const ipAllowed = await deps.rateLimiter.hit(`admin:login:ip:${getClientIp(request.headers)}`, 20, 60);
    const accountAllowed = ipAllowed && await deps.rateLimiter.hit(`admin:login:email:${hashValue(email, "email", deps)}`, 8, 60);
    if (!accountAllowed) return apiError(429, "RATE_LIMITED", "Too many sign-in attempts. Wait a minute and try again.");

    const account = await deps.store.findEnabledAccount(email);
    const valid = verifyPartnerPassword(password, account?.password_hash ?? DUMMY_PASSWORD_HASH);
    if (!account || !valid) return invalidSignIn();

    const token = generateSessionToken();
    const oldSession = sessionHash(request, deps);
    if (oldSession) await deps.store.revokeSession(oldSession);
    const created = await deps.store.createSession(
      hashValue(token, "session", deps), account, new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
    );
    if (!created) return invalidSignIn();

    const identity: AdminIdentity = { id: account.id, email: account.email, roles: account.roles };
    return apiJson(identity, 200, { "Set-Cookie": sessionCookie(token, SESSION_TTL_SECONDS, origin.origin) });
  } catch {
    return unavailable();
  }
}

export async function requireAdmin(
  request: NextRequest,
  role?: AdminRole,
  injected?: AdminRouteDeps,
): Promise<AdminIdentity | NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  if (!verifyBrowserOrigin(request.headers, deps.protocolOrigin).ok) {
    return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  }

  try {
    const hash = sessionHash(request, deps);
    const identity = hash ? await deps.store.findActiveSession(hash, new Date()) : null;
    if (!identity) return apiError(401, "UNAUTHENTICATED", "Sign in to the admin console to continue.");
    if (role && !identity.roles.includes(role)) {
      return apiError(403, "UNAUTHENTICATED", "This account does not have access to this admin area.");
    }
    return identity;
  } catch {
    return unavailable();
  }
}

export async function respondToAdminSessionDelete(request: NextRequest, injected?: AdminRouteDeps) {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  const origin = verifyBrowserOrigin(request.headers, deps.protocolOrigin);
  if (!origin.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");

  try {
    const hash = sessionHash(request, deps);
    if (hash) await deps.store.revokeSession(hash);
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store", "Set-Cookie": sessionCookie("", 0, origin.origin) },
    });
  } catch {
    return unavailable();
  }
}
