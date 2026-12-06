import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Loads apps/web/.env.local (and fallback .env files) into process.env for
 * standalone CLI and worker scripts. Existing process.env values take precedence.
 */
export async function loadLocalEnv(): Promise<void> {
  const webRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
  const repoRoot = resolve(webRoot, "..", "..");
  const candidates = [
    resolve(webRoot, ".env.local"),
    resolve(webRoot, ".env"),
    resolve(repoRoot, ".env.local"),
    resolve(repoRoot, ".env"),
  ];

  for (const filePath of candidates) {
    let raw: string;
    try {
      raw = await readFile(filePath, "utf8");
    } catch {
      continue;
    }

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIndex = trimmed.indexOf("=");
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}
