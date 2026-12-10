import { apiError } from "../../../../../lib/server/http";

export const runtime = "nodejs";

export async function POST() {
  return apiError(
    503,
    "TEMPORARILY_UNAVAILABLE",
    "B2B attestation intake is disabled until verifier worker integration is available.",
  );
}
