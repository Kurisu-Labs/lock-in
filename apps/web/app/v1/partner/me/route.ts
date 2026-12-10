import type { NextRequest } from "next/server";
import { respondToPartnerMe } from "../../../../lib/server/partner-console";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return respondToPartnerMe(request);
}
