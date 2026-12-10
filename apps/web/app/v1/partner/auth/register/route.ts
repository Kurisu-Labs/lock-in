import type { NextRequest } from "next/server";
import { respondToPartnerRegister } from "../../../../../lib/server/partner-onboarding";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return respondToPartnerRegister(request);
}
