import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { getServerConfig } from "./config";

export interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<T>>;
}

function shouldUseSsl(connectionString: string): boolean {
  const lower = connectionString.toLowerCase();
  if (lower.includes("sslmode=disable")) return false;
  if (lower.includes("sslmode=require") || lower.includes("supabase")) return true;
  try {
    const parsed = new URL(connectionString);
    return parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1";
  } catch {
    return false;
  }
}

export function createDbPool(connectionString: string): Pool {
  const useSsl = shouldUseSsl(connectionString);
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
}

const globalForDb = globalThis as unknown as {
  lockInPgPool?: Pool;
  lockInPgUrl?: string;
};

export function getDbPool(): Pool {
  const { databaseUrl } = getServerConfig();
  if (!databaseUrl) {
    throw new Error("LOCKIN_DATABASE_URL is not configured.");
  }

  if (!globalForDb.lockInPgPool || globalForDb.lockInPgUrl !== databaseUrl) {
    globalForDb.lockInPgPool = createDbPool(databaseUrl);
    globalForDb.lockInPgUrl = databaseUrl;
  }
  return globalForDb.lockInPgPool;
}

export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function acquireCommitmentLock(
  client: Queryable,
  commitmentAddress: string,
): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [commitmentAddress]);
}
