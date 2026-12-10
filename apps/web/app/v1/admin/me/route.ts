import { type NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/server/admin-auth";
import { apiJson } from "../../../../lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const result = await requireAdmin(request);
  return result instanceof NextResponse ? result : apiJson(result);
}
