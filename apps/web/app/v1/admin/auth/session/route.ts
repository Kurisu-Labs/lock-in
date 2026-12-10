import type { NextRequest } from "next/server";
import {
  respondToAdminSessionCreate,
  respondToAdminSessionDelete,
} from "../../../../../lib/server/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: NextRequest) {
  return respondToAdminSessionCreate(request);
}

export function DELETE(request: NextRequest) {
  return respondToAdminSessionDelete(request);
}
