import type { NextRequest } from "next/server";
import { respondToGetProofCredential } from "../../../../../lib/server/credential-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return respondToGetProofCredential(id);
}
