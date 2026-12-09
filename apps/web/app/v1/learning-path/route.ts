import type { NextRequest } from "next/server";
import { respondToLearningPath } from "../../../lib/server/learning-path-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return respondToLearningPath(request.headers.get("cookie"));
}
