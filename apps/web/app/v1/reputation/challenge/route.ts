import type { NextRequest } from "next/server";
import { respondToChallengeEligibility } from "../../../../lib/server/reputation-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return respondToChallengeEligibility(request.headers.get("cookie"));
}
