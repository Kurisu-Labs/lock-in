import type { NextRequest } from "next/server";
import { respondToCourseLab } from "../../../../../lib/server/learning-path-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  return respondToCourseLab(request.headers.get("cookie"), slug);
}
