import type { NextRequest } from "next/server";
import { respondToPartnerEmailLogin } from "../../../../../lib/server/partner-console";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return respondToPartnerEmailLogin(request);
}
