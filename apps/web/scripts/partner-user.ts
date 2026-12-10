import { randomUUID } from "node:crypto";
import { isValidB2bIssuerId } from "../lib/b2b/attestation";
import { getServerConfig } from "../lib/server/config";
import { createDbPool } from "../lib/server/db";
import { loadLocalEnv } from "../lib/server/env-loader";
import {
  hashPartnerPassword,
  normalizePartnerEmail,
} from "../lib/server/partner-console";

function parseFlags(argv: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token?.startsWith("--")) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value && !value.startsWith("--")) {
      flags[key] = value;
      i += 1;
    } else {
      flags[key] = "true";
    }
  }
  return flags;
}

async function main() {
  await loadLocalEnv();
  const flags = parseFlags(process.argv.slice(2));
  const email = normalizePartnerEmail(flags.email);
  if (!email) {
    throw new Error("Usage: npm run partner:user -- --email <email> --issuer <issuerId> --password <password> [--name <name>] [--disable]");
  }

  const config = getServerConfig();
  if (!config.databaseUrl) {
    throw new Error("LOCKIN_DATABASE_URL is required.");
  }

  const pool = createDbPool(config.databaseUrl);
  try {
    if (flags.disable === "true") {
      const result = await pool.query<{ email: string; issuer_id: string }>(
        `
        UPDATE partner_users
        SET status = 'DISABLED', updated_at = NOW()
        WHERE email = $1
        RETURNING email, issuer_id
        `,
        [email],
      );
      if (!result.rows[0]) {
        throw new Error(`Partner user not found: ${email}`);
      }
      console.log(`Disabled partner user ${result.rows[0].email} (issuer: ${result.rows[0].issuer_id}).`);
      return;
    }

    const issuerId = (flags.issuer ?? "").trim();
    if (!isValidB2bIssuerId(issuerId)) {
      throw new Error("--issuer must be a valid issuerId (3 to 64 lowercase letters, digits, or hyphens).");
    }
    const password = flags.password ?? "";
    if (password.length < 8 || password.length > 128) {
      throw new Error("--password must be between 8 and 128 characters.");
    }
    const displayName = flags.name?.trim() || null;
    const passwordHash = hashPartnerPassword(password);

    const res = await pool.query<{ id: string; email: string; issuer_id: string }>(
      `
      INSERT INTO partner_users (id, email, password_hash, issuer_id, display_name, status)
      VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
      ON CONFLICT (email) DO UPDATE SET
        password_hash = EXCLUDED.password_hash,
        issuer_id = EXCLUDED.issuer_id,
        display_name = COALESCE(EXCLUDED.display_name, partner_users.display_name),
        status = 'ACTIVE',
        updated_at = NOW()
      RETURNING id, email, issuer_id
      `,
      [randomUUID(), email, passwordHash, issuerId, displayName],
    );
    const saved = res.rows[0];
    console.log(`Provisioned active partner user ${saved.email} for issuer ${saved.issuer_id}.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("partner:user error:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});
