import type { NextRequest } from "next/server";
import { PostgresAuthStore, issueWalletChallenge } from "../../../../lib/server/auth";
import { getServerConfig } from "../../../../lib/server/config";
import { isValidSolanaPublicKey } from "../../../../lib/server/crypto";
import { getDbPool } from "../../../../lib/server/db";
import {
  PostgresRateLimitStore,
  apiError,
  apiJson,
  getClientIp,
  verifyBrowserOrigin,
} from "../../../../lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const config = getServerConfig();
  const originCheck = verifyBrowserOrigin(request.headers, config.appOrigin);
  if (!originCheck.ok) {
    return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !isValidSolanaPublicKey((body as { wallet?: unknown }).wallet)
  ) {
    return apiError(400, "BAD_REQUEST", "wallet must be a valid Solana public key.");
  }

  try {
    const pool = getDbPool();
    const rateLimiter = new PostgresRateLimitStore(pool);
    const ip = getClientIp(request.headers);
    const allowed = await rateLimiter.hit(`auth:challenge:${ip}`, 30, 60);
    if (!allowed) {
      return apiError(429, "RATE_LIMITED", "Too many sign-in attempts. Please wait a moment.");
    }

    const store = new PostgresAuthStore(pool);
    const result = await issueWalletChallenge(store, body, {
      origin: originCheck.origin,
      cluster: config.cluster,
      ttlSeconds: config.challengeTtlSeconds,
    });

    if (!result.ok) {
      return apiError(result.status, result.code, result.message);
    }
    return apiJson(result.data, result.status, result.headers);
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Authentication service is temporarily unavailable.",
    );
  }
}
