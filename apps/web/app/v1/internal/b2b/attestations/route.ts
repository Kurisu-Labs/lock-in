import type { NextRequest } from "next/server";
import { respondToB2bAttestation } from "../../../../../lib/server/b2b-verifier";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return respondToB2bAttestation(request);
}
