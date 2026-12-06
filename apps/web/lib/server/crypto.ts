import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map<string, number>(
  Array.from(BASE58_ALPHABET).map((ch, idx) => [ch, idx]),
);

const PUBLIC_KEY_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNATURE_BASE64_PATTERN = /^[A-Za-z0-9+/]{86}==$/;

// RFC 8410 SubjectPublicKeyInfo prefix for a 32-byte raw Ed25519 public key.
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function decodeBase58(input: string): Uint8Array | null {
  if (!input || !PUBLIC_KEY_PATTERN.test(input)) {
    return null;
  }

  const bytes: number[] = [0];
  for (const ch of input) {
    const digit = BASE58_MAP.get(ch);
    if (digit === undefined) return null;
    let carry = digit;
    for (let i = 0; i < bytes.length; i += 1) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  for (const ch of input) {
    if (ch === "1") bytes.push(0);
    else break;
  }

  return Uint8Array.from(bytes.reverse());
}

export function isValidSolanaPublicKey(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const decoded = decodeBase58(input);
  return decoded !== null && decoded.length === 32;
}

export function isValidUuid(input: unknown): input is string {
  return typeof input === "string" && UUID_PATTERN.test(input);
}

export function isValidSignatureBase64(input: unknown): input is string {
  return typeof input === "string" && SIGNATURE_BASE64_PATTERN.test(input);
}

export function verifySolanaEd25519Signature(
  walletBase58: string,
  messageUtf8: string,
  signatureBase64: string,
): boolean {
  if (!isValidSignatureBase64(signatureBase64)) return false;
  const rawPubkey = decodeBase58(walletBase58);
  if (rawPubkey?.length !== 32) return false;

  const signatureBytes = Buffer.from(signatureBase64, "base64");
  if (signatureBytes.length !== 64) return false;

  try {
    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(rawPubkey)]);
    const keyObject = createPublicKey({
      key: spkiDer,
      format: "der",
      type: "spki",
    });
    return verify(null, Buffer.from(messageUtf8, "utf8"), keyObject, signatureBytes);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string, secret: string): string {
  return createHash("sha256").update(`${secret}:${token}`, "utf8").digest("hex");
}

export function canonicalizeSubmissionPayload(payload: {
  answers: readonly { questionId: string; optionId: string }[];
  artifactUrl?: string;
}): string {
  const sortedAnswers = [...payload.answers]
    .map((entry) => ({
      questionId: entry.questionId,
      optionId: entry.optionId,
    }))
    .sort((a, b) => a.questionId.localeCompare(b.questionId));

  const canonical: {
    answers: { questionId: string; optionId: string }[];
    artifactUrl?: string;
  } = { answers: sortedAnswers };

  if (payload.artifactUrl !== undefined) {
    canonical.artifactUrl = payload.artifactUrl;
  }

  return sha256Hex(JSON.stringify(canonical));
}

export function uuidToBytes16(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) {
    throw new Error(`Invalid UUID: ${uuid}`);
  }
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

export function bytes16ToUuid(bytes: Uint8Array | readonly number[]): string {
  if (bytes.length !== 16) {
    throw new Error(`Expected 16 bytes for cohortId, received ${bytes.length}`);
  }
  const hex = Buffer.from(bytes).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function toRfc3339Seconds(input: Date | number): string {
  const date = typeof input === "number" ? new Date(input * 1000) : input;
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}
