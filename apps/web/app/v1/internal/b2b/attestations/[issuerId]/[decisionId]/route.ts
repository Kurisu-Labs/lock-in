import type { NextRequest } from "next/server";
import { respondToB2bAttestationStatus } from "../../../../../../../lib/server/b2b-verifier";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ issuerId: string; decisionId: string }> },
) {
  const params = await context.params;
  return respondToB2bAttestationStatus(request, params);
}
