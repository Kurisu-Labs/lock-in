import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDbPool, withTransaction } from "../lib/server/db";
import { loadLocalEnv } from "../lib/server/env-loader";

async function main() {
  await loadLocalEnv();
  const databaseUrl = process.env.LOCKIN_DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("LOCKIN_DATABASE_URL is required to run database migrations.");
  }

  const migrationsDir = fileURLToPath(new URL("./migrations", import.meta.url));
  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const pool = createDbPool(databaseUrl);
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const appliedRows = await pool.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations",
    );
    const applied = new Set(appliedRows.rows.map((row) => row.filename));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`skip  ${file} (already applied)`);
        continue;
      }

      const sql = await readFile(join(migrationsDir, file), "utf8");
      await withTransaction(pool, async (client) => {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename) VALUES ($1)",
          [file],
        );
      });
      console.log(`apply ${file}`);
    }

    console.log("Database migrations complete.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
