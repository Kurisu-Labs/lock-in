import type { NextRequest } from "next/server";
import { respondToPartnerAttestationDetail } from "../../../../../lib/server/partner-console";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ decisionId: string }> },
) {
  const { decisionId } = await context.params;
  return respondToPartnerAttestationDetail(request, decisionId);
}
