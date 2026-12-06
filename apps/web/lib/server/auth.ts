import { randomUUID } from "node:crypto";
import type { components } from "../generated/phase-a";
import {
  generateSessionToken,
  hashSessionToken,
  isValidSignatureBase64,
  isValidSolanaPublicKey,
  isValidUuid,
  toRfc3339Seconds,
  verifySolanaEd25519Signature,
} from "./crypto";
import type { Queryable } from "./db";
import type { ApiErrorCode } from "./http";

export const SESSION_COOKIE_NAME = "lockin_session";

export interface StoredChallenge {
  id: string;
  wallet: string;
  origin: string;
  cluster: string;
  message: string;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface StoredSession {
  id: string;
  tokenHash: string;
  wallet: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AuthStore {
  insertChallenge(challenge: Omit<StoredChallenge, "consumedAt">): Promise<void>;
  consumeChallenge(challengeId: string, now: Date): Promise<StoredChallenge | null>;
  insertSession(session: Omit<StoredSession, "revokedAt">): Promise<void>;
  findActiveSessionByHash(tokenHash: string, now: Date): Promise<StoredSession | null>;
  revokeSessionByHash(tokenHash: string, now: Date): Promise<void>;
}

export class PostgresAuthStore implements AuthStore {
  constructor(private readonly db: Queryable) {}

  async insertChallenge(challenge: Omit<StoredChallenge, "consumedAt">): Promise<void> {
    await this.db.query(
      `
      INSERT INTO auth_challenges (id, wallet, origin, cluster, message, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [
        challenge.id,
        challenge.wallet,
        challenge.origin,
        challenge.cluster,
        challenge.message,
        challenge.expiresAt.toISOString(),
      ],
    );
  }

  async consumeChallenge(challengeId: string, now: Date): Promise<StoredChallenge | null> {
    const result = await this.db.query<{
      id: string;
      wallet: string;
      origin: string;
      cluster: string;
      message: string;
      expires_at: Date | string;
      consumed_at: Date | string | null;
    }>(
      `
      UPDATE auth_challenges
      SET consumed_at = $2
      WHERE id = $1
        AND consumed_at IS NULL
        AND expires_at > $2
      RETURNING id, wallet, origin, cluster, message, expires_at, consumed_at
      `,
      [challengeId, now.toISOString()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      wallet: row.wallet,
      origin: row.origin,
      cluster: row.cluster,
      message: row.message,
      expiresAt: new Date(row.expires_at),
      consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
    };
  }

  async insertSession(session: Omit<StoredSession, "revokedAt">): Promise<void> {
    await this.db.query(
      `
      INSERT INTO wallet_sessions (id, token_hash, wallet, expires_at)
      VALUES ($1, $2, $3, $4)
      `,
      [session.id, session.tokenHash, session.wallet, session.expiresAt.toISOString()],
    );
  }

  async findActiveSessionByHash(tokenHash: string, now: Date): Promise<StoredSession | null> {
    const result = await this.db.query<{
      id: string;
      token_hash: string;
      wallet: string;
      expires_at: Date | string;
      revoked_at: Date | string | null;
    }>(
      `
      SELECT id, token_hash, wallet, expires_at, revoked_at
      FROM wallet_sessions
      WHERE token_hash = $1
        AND revoked_at IS NULL
        AND expires_at > $2
      LIMIT 1
      `,
      [tokenHash, now.toISOString()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      tokenHash: row.token_hash,
      wallet: row.wallet,
      expiresAt: new Date(row.expires_at),
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    };
  }

  async revokeSessionByHash(tokenHash: string, now: Date): Promise<void> {
    await this.db.query(
      `
      UPDATE wallet_sessions
      SET revoked_at = $2
      WHERE token_hash = $1 AND revoked_at IS NULL
      `,
      [tokenHash, now.toISOString()],
    );
  }
}

export class MemoryAuthStore implements AuthStore {
  readonly challenges = new Map<string, StoredChallenge>();
  readonly sessions = new Map<string, StoredSession>();

  async insertChallenge(challenge: Omit<StoredChallenge, "consumedAt">): Promise<void> {
    this.challenges.set(challenge.id, { ...challenge, consumedAt: null });
  }

  async consumeChallenge(challengeId: string, now: Date): Promise<StoredChallenge | null> {
    const existing = this.challenges.get(challengeId);
    if (!existing || existing.consumedAt !== null || existing.expiresAt.getTime() <= now.getTime()) {
      return null;
    }
    const updated: StoredChallenge = { ...existing, consumedAt: now };
    this.challenges.set(challengeId, updated);
    return updated;
  }

  async insertSession(session: Omit<StoredSession, "revokedAt">): Promise<void> {
    this.sessions.set(session.tokenHash, { ...session, revokedAt: null });
  }

  async findActiveSessionByHash(tokenHash: string, now: Date): Promise<StoredSession | null> {
    const existing = this.sessions.get(tokenHash);
    if (!existing || existing.revokedAt !== null || existing.expiresAt.getTime() <= now.getTime()) {
      return null;
    }
    return existing;
  }

  async revokeSessionByHash(tokenHash: string, now: Date): Promise<void> {
    const existing = this.sessions.get(tokenHash);
    if (existing && existing.revokedAt === null) {
      this.sessions.set(tokenHash, { ...existing, revokedAt: now });
    }
  }
}

export function buildChallengeMessage(params: {
  origin: string;
  cluster: "devnet";
  wallet: string;
  challengeId: string;
}): string {
  return [
    "Lock-In Devnet Sign-In",
    `Origin: ${params.origin}`,
    `Cluster: ${params.cluster}`,
    `Wallet: ${params.wallet}`,
    `Challenge: ${params.challengeId}`,
  ].join("\n");
}

export function buildSessionCookie(
  token: string,
  maxAgeSeconds: number,
  isHttps: boolean,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function extractSessionCookieToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const segment of cookieHeader.split(";")) {
    const trimmed = segment.trim();
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = trimmed.slice(0, eqIndex).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = trimmed.slice(eqIndex + 1).trim();
      return value.length > 0 ? value : null;
    }
  }
  return null;
}

export type ServiceResult<T> =
  | { ok: true; status: number; data: T; headers?: Record<string, string> }
  | { ok: false; status: number; code: ApiErrorCode; message: string };

export async function issueWalletChallenge(
  store: AuthStore,
  input: unknown,
  options: {
    origin: string;
    cluster: "devnet";
    ttlSeconds: number;
    now?: Date;
  },
): Promise<ServiceResult<components["schemas"]["WalletChallenge"]>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, status: 400, code: "BAD_REQUEST", message: "Request body must be an object." };
  }
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "wallet") {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: "Request body must contain only a wallet public key.",
    };
  }
  const wallet = (input as { wallet: unknown }).wallet;
  if (!isValidSolanaPublicKey(wallet)) {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: "Provide a valid Base58 Solana public key.",
    };
  }

  const now = options.now ?? new Date();
  const expiresAt = new Date(now.getTime() + options.ttlSeconds * 1000);
  const challengeId = randomUUID();
  const message = buildChallengeMessage({
    origin: options.origin,
    cluster: options.cluster,
    wallet,
    challengeId,
  });

  await store.insertChallenge({
    id: challengeId,
    wallet,
    origin: options.origin,
    cluster: options.cluster,
    message,
    expiresAt,
  });

  return {
    ok: true,
    status: 201,
    data: {
      challengeId,
      message,
      expiresAt: toRfc3339Seconds(expiresAt),
    },
  };
}

export async function createWalletSessionFromChallenge(
  store: AuthStore,
  input: unknown,
  options: {
    origin: string;
    cluster: "devnet";
    sessionSecret: string;
    sessionTtlSeconds: number;
    now?: Date;
  },
): Promise<ServiceResult<{ wallet: string }>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, status: 400, code: "BAD_REQUEST", message: "Request body must be an object." };
  }
  const keys = Object.keys(input);
  if (keys.length !== 2 || !keys.includes("challengeId") || !keys.includes("signature")) {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: "Request body must contain only challengeId and signature.",
    };
  }
  const { challengeId, signature } = input as { challengeId: unknown; signature: unknown };
  if (!isValidUuid(challengeId) || !isValidSignatureBase64(signature)) {
    return {
      ok: false,
      status: 400,
      code: "BAD_REQUEST",
      message: "Provide a valid challengeId UUID and 64-byte base64 signature.",
    };
  }

  const now = options.now ?? new Date();
  const challenge = await store.consumeChallenge(challengeId, now);
  if (
    !challenge ||
    challenge.origin !== options.origin ||
    challenge.cluster !== options.cluster
  ) {
    return {
      ok: false,
      status: 401,
      code: "CHALLENGE_INVALID",
      message: "The sign-in challenge is invalid, expired, or already used.",
    };
  }

  const verified = verifySolanaEd25519Signature(challenge.wallet, challenge.message, signature);
  if (!verified) {
    return {
      ok: false,
      status: 401,
      code: "CHALLENGE_INVALID",
      message: "Wallet signature verification failed.",
    };
  }

  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token, options.sessionSecret);
  const expiresAt = new Date(now.getTime() + options.sessionTtlSeconds * 1000);
  await store.insertSession({
    id: randomUUID(),
    tokenHash,
    wallet: challenge.wallet,
    expiresAt,
  });

  const isHttps = options.origin.startsWith("https://");
  return {
    ok: true,
    status: 200,
    data: { wallet: challenge.wallet },
    headers: {
      "Set-Cookie": buildSessionCookie(token, options.sessionTtlSeconds, isHttps),
    },
  };
}

export async function clearWalletSession(
  store: AuthStore,
  cookieHeader: string | null,
  options: {
    origin: string;
    sessionSecret: string;
    now?: Date;
  },
): Promise<{ status: 204; headers: Record<string, string> }> {
  const token = extractSessionCookieToken(cookieHeader);
  if (token) {
    const tokenHash = hashSessionToken(token, options.sessionSecret);
    await store.revokeSessionByHash(tokenHash, options.now ?? new Date());
  }
  const isHttps = options.origin.startsWith("https://");
  return {
    status: 204,
    headers: {
      "Set-Cookie": buildSessionCookie("", 0, isHttps),
    },
  };
}

export async function resolveWalletSession(
  store: AuthStore,
  cookieHeader: string | null,
  sessionSecret: string,
  now: Date = new Date(),
): Promise<string | null> {
  const token = extractSessionCookieToken(cookieHeader);
  if (!token) return null;
  const tokenHash = hashSessionToken(token, sessionSecret);
  const session = await store.findActiveSessionByHash(tokenHash, now);
  return session?.wallet ?? null;
}
