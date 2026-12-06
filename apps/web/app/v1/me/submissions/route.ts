import type { NextRequest } from "next/server";
import {
  PostgresAuthStore,
  extractSessionCookieToken,
  resolveWalletSession,
} from "../../../../lib/server/auth";
import { getServerConfig } from "../../../../lib/server/config";
import { getDbPool } from "../../../../lib/server/db";
import {
  PostgresRateLimitStore,
  apiError,
  apiJson,
  verifyBrowserOrigin,
} from "../../../../lib/server/http";
import { getSolanaChainClient } from "../../../../lib/server/solana";
import {
  PostgresSubmissionStore,
  recordLearnerSubmission,
} from "../../../../lib/server/submission-service";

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

  const cookieHeader = request.headers.get("cookie");
  if (!extractSessionCookieToken(cookieHeader)) {
    return apiError(401, "UNAUTHENTICATED", "Sign in with your wallet.");
  }

  let wallet: string | null;
  let pool: ReturnType<typeof getDbPool>;
  try {
    pool = getDbPool();
    const authStore = new PostgresAuthStore(pool);
    wallet = await resolveWalletSession(
      authStore,
      cookieHeader,
      config.sessionSecret,
    );
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Session service is temporarily unavailable.",
    );
  }

  if (!wallet) {
    return apiError(401, "UNAUTHENTICATED", "Sign in with your wallet.");
  }

  try {
    const rateLimiter = new PostgresRateLimitStore(pool);
    const allowed = await rateLimiter.hit(`submissions:${wallet}`, 20, 60);
    if (!allowed) {
      return apiError(429, "RATE_LIMITED", "Too many submission requests. Please wait a moment.");
    }
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Submission service is temporarily unavailable.",
    );
  }

  const chain = getSolanaChainClient(config.rpcUrl, config.programId);
  const store = new PostgresSubmissionStore(pool);
  const result = await recordLearnerSubmission(chain, store, {
    wallet,
    idempotencyKey: request.headers.get("idempotency-key"),
    body,
    config,
  });

  if (!result.ok) {
    return apiError(result.status, result.code, result.message);
  }
  return apiJson(result.data, result.status, result.headers);
}
