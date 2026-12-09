import type { NextRequest } from "next/server";
import { respondToIssueMyCredential } from "../../../../lib/server/credential-service";
import { apiError } from "../../../../lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Request body must be valid JSON.");
  }

  return respondToIssueMyCredential(request.headers.get("cookie"), body);
}
