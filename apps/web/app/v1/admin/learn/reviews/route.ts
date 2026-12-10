import type { NextRequest } from "next/server";
import { requireAdmin } from "../../../../../lib/server/admin-auth";
import {
  getAdminReviewTarget,
  listAdminReviews,
  reviewPublicKey,
} from "../../../../../lib/server/admin-review";
import { apiError, apiJson } from "../../../../../lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request, "learn");
  if (admin instanceof Response) return admin;

  const requestedCursor = request.nextUrl.searchParams.get("cursor");
  const cursor = requestedCursor === null ? null : reviewPublicKey(requestedCursor);
  if (requestedCursor !== null && cursor === null) {
    return apiError(400, "BAD_REQUEST", "Review cursor must be a wallet address.");
  }

  try {
    const target = await getAdminReviewTarget();
    if (target) return apiJson(await listAdminReviews(target, cursor));
  } catch {
    // Return a generic service error to avoid exposing database or RPC configuration.
  }
  return apiError(503, "TEMPORARILY_UNAVAILABLE", "Learn review is temporarily unavailable.");
}
