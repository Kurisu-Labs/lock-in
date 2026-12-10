import type { NextRequest } from "next/server";
import { respondToPartnerUpdateSigningKey } from "../../../../../lib/server/partner-onboarding";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest) {
  return respondToPartnerUpdateSigningKey(request);
}
