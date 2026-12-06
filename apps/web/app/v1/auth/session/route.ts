import { type NextRequest, NextResponse } from "next/server";
import {
  PostgresAuthStore,
  buildSessionCookie,
  clearWalletSession,
  createWalletSessionFromChallenge,
  extractSessionCookieToken,
} from "../../../../lib/server/auth";
import { getServerConfig } from "../../../../lib/server/config";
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

  try {
    const pool = getDbPool();
    const rateLimiter = new PostgresRateLimitStore(pool);
    const ip = getClientIp(request.headers);
    const allowed = await rateLimiter.hit(`auth:session:${ip}`, 30, 60);
    if (!allowed) {
      return apiError(429, "RATE_LIMITED", "Too many sign-in attempts. Please wait a moment.");
    }

    const store = new PostgresAuthStore(pool);
    const result = await createWalletSessionFromChallenge(store, body, {
      origin: originCheck.origin,
      cluster: config.cluster,
      sessionSecret: config.sessionSecret,
      sessionTtlSeconds: config.sessionTtlSeconds,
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

export async function DELETE(request: NextRequest) {
  const config = getServerConfig();
  const originCheck = verifyBrowserOrigin(request.headers, config.appOrigin);
  if (!originCheck.ok) {
    return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  }

  const cookieHeader = request.headers.get("cookie");
  if (!extractSessionCookieToken(cookieHeader)) {
    return new NextResponse(null, {
      status: 204,
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": buildSessionCookie("", 0, originCheck.origin.startsWith("https://")),
      },
    });
  }

  try {
    const pool = getDbPool();
    const store = new PostgresAuthStore(pool);
    const cleared = await clearWalletSession(store, cookieHeader, {
      origin: originCheck.origin,
      sessionSecret: config.sessionSecret,
    });

    return new NextResponse(null, {
      status: cleared.status,
      headers: {
        "Cache-Control": "no-store",
        ...cleared.headers,
      },
    });
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Authentication service is temporarily unavailable.",
    );
  }
}
