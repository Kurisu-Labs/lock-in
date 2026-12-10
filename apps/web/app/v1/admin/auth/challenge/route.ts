import type { NextRequest } from "next/server";
import { respondToAdminChallenge } from "../../../../../lib/server/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: NextRequest) {
  return respondToAdminChallenge(request);
}
