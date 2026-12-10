import type { NextRequest } from "next/server";
import { respondToIssueMyCredential } from "../../../../lib/server/credential-service";
import { getServerConfig } from "../../../../lib/server/config";
import { apiError, verifyBrowserOrigin } from "../../../../lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!verifyBrowserOrigin(request.headers, getServerConfig().appOrigin).ok) {
    return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Request body must be valid JSON.");
  }

  return respondToIssueMyCredential(request.headers.get("cookie"), body);
}
