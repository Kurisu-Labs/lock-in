import { createHmac, randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { type AuthStore, PostgresAuthStore, type ServiceResult } from "./auth";
import { getServerConfig } from "./config";
import {
  generateSessionToken,
  isValidSignatureBase64,
  isValidSolanaPublicKey,
  isValidUuid,
  toRfc3339Seconds,
  verifySolanaEd25519Signature,
} from "./crypto";
import { getDbPool } from "./db";
import {
  type ApiErrorCode,
  PostgresRateLimitStore,
  type RateLimitStore,
  apiError,
  apiJson,
  getClientIp,
  verifyBrowserOrigin,
} from "./http";
import { getProtocolOrigin } from "./partner-console";

const ADMIN_COOKIE_NAME = "lockin_admin_session";
const ADMIN_DOMAIN = "lock-in.admin.console.v1";
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export type AdminRole = "learn" | "protocol";

export interface AdminIdentity {
  wallet: string;
  roles: AdminRole[];
}

export interface AdminRouteDeps {
  store: AuthStore;
  rateLimiter: RateLimitStore;
  protocolOrigin: string;
  cluster: "devnet";
  sessionSecret: string;
  challengeTtlSeconds: number;
  wallets: ReadonlyMap<string, readonly AdminRole[]>;
}

export function parseAdminWallets(raw: string | undefined): Map<string, readonly AdminRole[]> {
  const wallets = new Map<string, readonly AdminRole[]>();
  if (!raw) return wallets;

  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return wallets;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return wallets;

  for (const [wallet, roles] of Object.entries(input)) {
    if (!isValidSolanaPublicKey(wallet) || !Array.isArray(roles) || !roles.every(isAdminRole)) {
      return new Map();
    }
    if (roles.length > 0) wallets.set(wallet, [...new Set(roles)]);
  }
  return wallets;
}

function isAdminRole(value: unknown): value is AdminRole {
  return value === "learn" || value === "protocol";
}

function loadDeps(injected?: AdminRouteDeps): AdminRouteDeps | null {
  if (injected) return injected;
  try {
    const config = getServerConfig();
    if (!config.databaseUrl || !config.sessionSecret) return null;
    const pool = getDbPool();
    return {
      store: new PostgresAuthStore(pool),
      rateLimiter: new PostgresRateLimitStore(pool),
      protocolOrigin: getProtocolOrigin(),
      cluster: config.cluster,
      sessionSecret: config.sessionSecret,
      challengeTtlSeconds: config.challengeTtlSeconds,
      wallets: parseAdminWallets(process.env.LOCKIN_ADMIN_WALLETS_JSON),
    };
  } catch {
    return null;
  }
}

function unavailable() {
  return apiError(503, "TEMPORARILY_UNAVAILABLE", "Admin authentication is temporarily unavailable.");
}

function fail(status: number, code: ApiErrorCode, message: string) {
  return { ok: false as const, status, code, message };
}

function sessionHash(token: string, deps: AdminRouteDeps): string {
  return createHmac("sha256", deps.sessionSecret)
    .update(JSON.stringify([ADMIN_DOMAIN, deps.protocolOrigin, token]), "utf8")
    .digest("hex");
}

function sessionCookie(token: string, maxAge: number, origin: string): string {
  const parts = [
    `${ADMIN_COOKIE_NAME}=${token}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAge}`,
  ];
  if (origin.startsWith("https://")) parts.push("Secure");
  return parts.join("; ");
}

async function issueChallenge(
  deps: AdminRouteDeps,
  body: Record<string, unknown>,
  origin: string,
): Promise<ServiceResult<{ challengeId: string; message: string; expiresAt: string }>> {
  const { wallet } = body;
  if (Object.keys(body).length !== 1 || !isValidSolanaPublicKey(wallet)) {
    return fail(400, "BAD_REQUEST", "Provide a valid Solana wallet public key.");
  }
  if (!deps.wallets.get(wallet)?.length) {
    return fail(403, "UNAUTHENTICATED", "This wallet does not have admin access.");
  }

  const challengeId = randomUUID();
  const expiresAt = new Date(Date.now() + deps.challengeTtlSeconds * 1000);
  const message = [
    "Lock-In Admin Sign-In",
    `Domain: ${ADMIN_DOMAIN}`,
    `Origin: ${origin}`,
    `Cluster: ${deps.cluster}`,
    `Wallet: ${wallet}`,
    `Challenge: ${challengeId}`,
    `Expires: ${toRfc3339Seconds(expiresAt)}`,
  ].join("\n");

  await deps.store.insertChallenge({
    id: challengeId,
    wallet,
    origin,
    cluster: `admin:${deps.cluster}`,
    message,
    expiresAt,
  });
  return {
    ok: true,
    status: 201,
    data: { challengeId, message, expiresAt: toRfc3339Seconds(expiresAt) },
  };
}

async function createSession(
  deps: AdminRouteDeps,
  body: Record<string, unknown>,
  origin: string,
): Promise<ServiceResult<AdminIdentity>> {
  const { challengeId, signature } = body;
  if (Object.keys(body).length !== 2 || !isValidUuid(challengeId) || !isValidSignatureBase64(signature)) {
    return fail(400, "BAD_REQUEST", "Provide a valid challenge ID and wallet signature.");
  }

  const now = new Date();
  const challenge = await deps.store.consumeChallenge(challengeId, now);
  if (!challenge || challenge.origin !== origin || challenge.cluster !== `admin:${deps.cluster}`) {
    return fail(401, "CHALLENGE_INVALID", "The sign-in challenge is invalid, expired, or already used.");
  }
  const roles = deps.wallets.get(challenge.wallet);
  if (!roles?.length || !verifySolanaEd25519Signature(challenge.wallet, challenge.message, signature)) {
    return fail(401, "CHALLENGE_INVALID", "Admin wallet verification failed.");
  }

  const token = generateSessionToken();
  await deps.store.insertSession({
    id: randomUUID(),
    tokenHash: sessionHash(token, deps),
    wallet: challenge.wallet,
    expiresAt: new Date(now.getTime() + SESSION_TTL_SECONDS * 1000),
  });
  return {
    ok: true,
    status: 200,
    data: { wallet: challenge.wallet, roles: [...roles] },
    headers: { "Set-Cookie": sessionCookie(token, SESSION_TTL_SECONDS, origin) },
  };
}

async function respondToAuthPost(
  request: NextRequest,
  operation: "challenge" | "session",
  injected?: AdminRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  const origin = verifyBrowserOrigin(request.headers, deps.protocolOrigin);
  if (!origin.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");

  try {
    const ip = getClientIp(request.headers);
    const allowed = await deps.rateLimiter.hit(`admin:${operation}:ip:${ip}`, 20, 60);
    if (!allowed) return apiError(429, "RATE_LIMITED", "Too many sign-in attempts. Wait a minute and try again.");
  } catch {
    return unavailable();
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError(400, "BAD_REQUEST", "Request body must be an object.");
  }

  try {
    const input = body as Record<string, unknown>;
    const result = operation === "challenge"
      ? await issueChallenge(deps, input, origin.origin)
      : await createSession(deps, input, origin.origin);
    return result.ok
      ? apiJson(result.data, result.status, result.headers)
      : apiError(result.status, result.code, result.message);
  } catch {
    return unavailable();
  }
}

export function respondToAdminChallenge(request: NextRequest, injected?: AdminRouteDeps) {
  return respondToAuthPost(request, "challenge", injected);
}

export function respondToAdminSessionCreate(request: NextRequest, injected?: AdminRouteDeps) {
  return respondToAuthPost(request, "session", injected);
}

async function resolveSession(request: NextRequest, deps: AdminRouteDeps) {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return null;
  const hash = sessionHash(token, deps);
  const now = new Date();
  const session = await deps.store.findActiveSessionByHash(hash, now);
  if (!session) return null;
  const roles = deps.wallets.get(session.wallet);
  if (!roles?.length) {
    await deps.store.revokeSessionByHash(hash, now);
    return null;
  }
  return { wallet: session.wallet, roles: [...roles], hash };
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
    const session = await resolveSession(request, deps);
    if (!session) return apiError(401, "UNAUTHENTICATED", "Sign in to the admin console to continue.");
    if (role && !session.roles.includes(role)) {
      return apiError(403, "UNAUTHENTICATED", "This wallet does not have access to this admin area.");
    }
    return { wallet: session.wallet, roles: session.roles };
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
    const session = await resolveSession(request, deps);
    if (session) await deps.store.revokeSessionByHash(session.hash, new Date());
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store", "Set-Cookie": sessionCookie("", 0, origin.origin) },
    });
  } catch {
    return unavailable();
  }
}
