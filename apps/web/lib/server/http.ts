import { NextResponse } from "next/server";
import type { components } from "../generated/phase-a";
import type { Queryable } from "./db";

export type ApiErrorCode = components["schemas"]["Error"]["code"];

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  extraHeaders?: Record<string, string>,
): NextResponse<components["schemas"]["Error"]> {
  return NextResponse.json(
    { code, message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...extraHeaders,
      },
    },
  );
}

export function apiJson<T>(
  body: T,
  status = 200,
  extraHeaders?: Record<string, string>,
): NextResponse<T> {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function normalizeOrigin(raw: string): string {
  try {
    return new URL(raw).origin;
  } catch {
    return raw.trim().replace(/\/+$/, "");
  }
}

export function getAllowedOrigins(configuredOrigin: string): Set<string> {
  const allowed = new Set<string>();
  const primary = normalizeOrigin(configuredOrigin);
  allowed.add(primary);

  // Support localhost <-> 127.0.0.1 parity during local development.
  try {
    const parsed = new URL(primary);
    if (parsed.hostname === "localhost") {
      parsed.hostname = "127.0.0.1";
      allowed.add(parsed.origin);
    } else if (parsed.hostname === "127.0.0.1") {
      parsed.hostname = "localhost";
      allowed.add(parsed.origin);
    }
  } catch {
    // Keep primary only.
  }

  return allowed;
}

export interface OriginCheckResult {
  ok: boolean;
  origin: string;
}

export function verifyBrowserOrigin(
  headers: Headers,
  configuredOrigin: string,
): OriginCheckResult {
  const allowed = getAllowedOrigins(configuredOrigin);
  const originHeader = headers.get("origin");
  const secFetchSite = headers.get("sec-fetch-site");

  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return { ok: false, origin: originHeader ?? "" };
  }

  if (originHeader) {
    const normalized = normalizeOrigin(originHeader);
    return { ok: allowed.has(normalized), origin: normalized };
  }

  // Non-browser clients (e.g. curl/tests) may omit Origin; reject only mismatched Referer.
  const referer = headers.get("referer");
  if (referer) {
    const normalized = normalizeOrigin(referer);
    return { ok: allowed.has(normalized), origin: normalized };
  }

  return { ok: true, origin: normalizeOrigin(configuredOrigin) };
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return headers.get("x-real-ip")?.trim() || "local";
}

export interface RateLimitStore {
  hit(bucketKey: string, limit: number, windowSeconds: number, now?: Date): Promise<boolean>;
}

export class PostgresRateLimitStore implements RateLimitStore {
  constructor(private readonly db: Queryable) {}

  async hit(
    bucketKey: string,
    limit: number,
    windowSeconds: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    const resetAt = new Date(now.getTime() + windowSeconds * 1000);
    const result = await this.db.query<{ count: number }>(
      `
      INSERT INTO rate_limit_buckets (bucket_key, count, reset_at)
      VALUES ($1, 1, $2)
      ON CONFLICT (bucket_key) DO UPDATE SET
        count = CASE
          WHEN rate_limit_buckets.reset_at <= $3 THEN 1
          ELSE rate_limit_buckets.count + 1
        END,
        reset_at = CASE
          WHEN rate_limit_buckets.reset_at <= $3 THEN $2
          ELSE rate_limit_buckets.reset_at
        END
      RETURNING count
      `,
      [bucketKey, resetAt.toISOString(), now.toISOString()],
    );
    const count = result.rows[0]?.count ?? 1;
    return count <= limit;
  }
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, { count: number; resetAtMs: number }>();

  async hit(
    bucketKey: string,
    limit: number,
    windowSeconds: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    const nowMs = now.getTime();
    const current = this.buckets.get(bucketKey);
    if (!current || current.resetAtMs <= nowMs) {
      this.buckets.set(bucketKey, {
        count: 1,
        resetAtMs: nowMs + windowSeconds * 1000,
      });
      return true;
    }
    current.count += 1;
    return current.count <= limit;
  }
}
