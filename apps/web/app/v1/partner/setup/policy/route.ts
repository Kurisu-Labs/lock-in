import type { NextRequest } from "next/server";
import { respondToPartnerUpdatePolicy } from "../../../../../lib/server/partner-onboarding";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest) {
  return respondToPartnerUpdatePolicy(request);
}
