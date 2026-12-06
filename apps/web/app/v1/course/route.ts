import { getServerConfig } from "../../../lib/server/config";
import { getPublishedCourse } from "../../../lib/server/course-service";
import { apiError, apiJson } from "../../../lib/server/http";
import { getSolanaChainClient } from "../../../lib/server/solana";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const config = getServerConfig();
  const chain = getSolanaChainClient(config.rpcUrl, config.programId);
  const result = await getPublishedCourse(chain, config);

  if (!result.ok) {
    return apiError(result.status, result.code, result.message);
  }
  return apiJson(result.data, result.status, result.headers);
}
