import type { NextRequest } from "next/server";
import { isValidB2bIssuerId } from "../../../../../../../lib/b2b/attestation";
import { requireAdmin } from "../../../../../../../lib/server/admin-auth";
import {
  applyIssuerAdminAction,
  parseIssuerAdminAction,
} from "../../../../../../../lib/server/b2b-issuer-store";
import { getDbPool } from "../../../../../../../lib/server/db";
import { apiError, apiJson } from "../../../../../../../lib/server/http";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ issuerId: string }> },
) {
  const admin = await requireAdmin(request, "protocol");
  if (admin instanceof Response) return admin;

  const { issuerId } = await params;
  const action = parseIssuerAdminAction(await request.json().catch(() => null));
  if (!isValidB2bIssuerId(issuerId) || !action) {
    return apiError(400, "BAD_REQUEST", "Provide a valid issuer ID and action. Rejection requires a reason.");
  }

  try {
    const result = await applyIssuerAdminAction(getDbPool(), issuerId, admin.wallet, action);
    if (result === "NOT_FOUND") return apiError(404, "ISSUER_NOT_REGISTERED", "No application was found for this issuer.");
    if (result === "CONFLICT") return apiError(409, "ISSUER_STATUS_CONFLICT", "The issuer status has changed. Refresh and try again.");
    return apiJson({ status: "APPLIED" });
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "Issuer approval is temporarily unavailable.");
  }
}
