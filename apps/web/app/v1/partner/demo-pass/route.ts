import type { NextRequest } from "next/server";
import { respondToPartnerDemoPass } from "../../../../lib/server/partner-demo-pass";

export const runtime = "nodejs";

export function GET(request: NextRequest) {
  return respondToPartnerDemoPass(request);
}

export function POST(request: NextRequest) {
  return respondToPartnerDemoPass(request);
}
