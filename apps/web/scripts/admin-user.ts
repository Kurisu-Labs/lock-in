import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { getServerConfig } from "../lib/server/config";
import { createDbPool } from "../lib/server/db";
import { loadLocalEnv } from "../lib/server/env-loader";
import { hashPartnerPassword, normalizePartnerEmail } from "../lib/server/partner-console";

async function readPassword() {
  if (process.stdin.isTTY) throw new Error("Supply the password through stdin. See docs/lock-in-admin-devnet.md.");
  let input = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    input += chunk;
    if (input.length > 130) throw new Error("Password must contain 12 to 128 characters.");
  }
  const password = input.replace(/\r?\n$/, "");
  if (password.length < 12 || password.length > 128 || (/[\r\n]/.test(password) || password.includes("\0"))) {
    throw new Error("Password must contain 12 to 128 characters on one line.");
  }
  return password;
}

async function main() {
  const { values } = parseArgs({
    options: { email: { type: "string" }, roles: { type: "string" }, disable: { type: "boolean" } },
  });
  const email = normalizePartnerEmail(values.email);
  if (!email) throw new Error("Use --email <team-email> with --roles learn,protocol or --disable.");

  await loadLocalEnv();
  const { databaseUrl } = getServerConfig();
  if (!databaseUrl) throw new Error("LOCKIN_DATABASE_URL is required.");

  const db = createDbPool(databaseUrl);
  try {
    if (values.disable) {
      const result = await db.query(`
        UPDATE public.admin_users SET enabled = FALSE, credential_version = credential_version + 1, updated_at = NOW()
        WHERE email = $1
      `, [email]);
      if (result.rowCount !== 1) throw new Error("No internal admin account matched that email.");
      console.log(`Disabled admin account for ${email}.`);
      return;
    }

    const roles = [...new Set(values.roles?.split(",").map((role) => role.trim()).filter(Boolean))];
    if (!roles.length || roles.some((role) => role !== "learn" && role !== "protocol")) {
      throw new Error("--roles must contain learn, protocol, or both.");
    }
    const password = await readPassword();
    await db.query(`
      INSERT INTO public.admin_users (id, email, password_hash, roles)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (email) DO UPDATE SET
        password_hash = EXCLUDED.password_hash, roles = EXCLUDED.roles, enabled = TRUE,
        credential_version = admin_users.credential_version + 1, updated_at = NOW()
    `, [randomUUID(), email, hashPartnerPassword(password), roles]);
    console.log(`Provisioned admin account for ${email} (${roles.join(", ")}).`);
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  console.error("admin:user error:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
