import type { NextRequest } from "next/server";
import { respondToChallengeContent } from "../../../../lib/server/reputation-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  return respondToChallengeContent(request.headers.get("cookie"), slug);
}
