import type { NextRequest } from "next/server";
import { respondToPartnerChallenge } from "../../../../../lib/server/partner-console";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return respondToPartnerChallenge(request);
}
