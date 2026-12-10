import type { NextRequest } from "next/server";
import {
  respondToPartnerSessionCreate,
  respondToPartnerSessionDelete,
} from "../../../../../lib/server/partner-console";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return respondToPartnerSessionCreate(request);
}

export async function DELETE(request: NextRequest) {
  return respondToPartnerSessionDelete(request);
}
