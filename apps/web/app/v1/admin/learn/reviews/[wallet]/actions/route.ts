import type { NextRequest } from "next/server";
import { requireAdmin } from "../../../../../../../lib/server/admin-auth";
import {
  applyAdminReviewAction,
  getAdminReviewTarget,
  parseAdminReviewAction,
  reviewPublicKey,
} from "../../../../../../../lib/server/admin-review";
import { apiError, apiJson } from "../../../../../../../lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ wallet: string }> },
) {
  const admin = await requireAdmin(request, "learn");
  if (admin instanceof Response) return admin;

  const wallet = reviewPublicKey((await params).wallet);
  const action = parseAdminReviewAction(await request.json().catch(() => null));
  if (!wallet || !action) {
    return apiError(400, "BAD_REQUEST", "Provide a valid learner wallet, review action, and reason.");
  }

  try {
    const target = await getAdminReviewTarget();
    if (target) {
      const status = await applyAdminReviewAction(target, wallet, admin.wallet, action.action, action.reason, action.submissionId);
      if (status === "NOT_FOUND") {
        return apiError(404, "COMMITMENT_NOT_FOUND", "This learner has no commitment for the configured course.");
      }
      if (status === "UNAVAILABLE") {
        return apiError(409, "COMMITMENT_ALREADY_DECIDED", "This review action is no longer available.");
      }
      return apiJson({ status });
    }
  } catch {
    // Return a generic service error to avoid exposing database or RPC configuration.
  }
  return apiError(503, "TEMPORARILY_UNAVAILABLE", "Learn review is temporarily unavailable.");
}
