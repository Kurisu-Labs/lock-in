import type { NextRequest } from "next/server";
import {
  PostgresAuthStore,
  extractSessionCookieToken,
  resolveWalletSession,
} from "../../../../lib/server/auth";
import {
  PostgresPrivateLearningReader,
  getMyCommitmentProjection,
} from "../../../../lib/server/commitment-service";
import { getServerConfig } from "../../../../lib/server/config";
import { getDbPool } from "../../../../lib/server/db";
import { apiError, apiJson } from "../../../../lib/server/http";
import { getSolanaChainClient } from "../../../../lib/server/solana";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const config = getServerConfig();
  const cookieHeader = request.headers.get("cookie");
  if (!extractSessionCookieToken(cookieHeader)) {
    return apiError(401, "UNAUTHENTICATED", "Sign in with your wallet.");
  }

  let wallet: string | null;
  let pool: ReturnType<typeof getDbPool>;
  try {
    pool = getDbPool();
    const authStore = new PostgresAuthStore(pool);
    wallet = await resolveWalletSession(authStore, cookieHeader, config.sessionSecret);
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

  const chain = getSolanaChainClient(config.rpcUrl, config.programId);
  const learningReader = new PostgresPrivateLearningReader(pool);
  const result = await getMyCommitmentProjection(chain, learningReader, wallet, config);

  if (!result.ok) {
    return apiError(result.status, result.code, result.message);
  }
  return apiJson(result.data, result.status, result.headers);
}
