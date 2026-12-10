import {
  type KeyObject,
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
} from "node:crypto";
import type { components } from "../generated/phase-a";

export const B2B_ATTESTATION_DOMAIN = "lock-in.b2b.attestation.v1" as const;
export const B2B_ATTESTATION_VERSION = "1" as const;
export const MAX_ATTESTATION_TTL_SECONDS = 24 * 60 * 60;
export const MAX_ISSUED_AT_SKEW_SECONDS = 60;

export type B2bAttestationPayload = components["schemas"]["B2bAttestationPayload"];
export type B2bAttestationSubmissionRequest =
  components["schemas"]["B2bAttestationSubmissionRequest"];
export type B2bAttestationDecisionResponse =
  components["schemas"]["B2bAttestationDecisionResponse"];
export type B2bAttestationStatusResponse =
  components["schemas"]["B2bAttestationStatusResponse"];
export type B2bExecutionErrorCode =
  components["schemas"]["B2bExecutionErrorCode"];

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map<string, number>(
  Array.from(BASE58_ALPHABET).map((ch, idx) => [ch, idx]),
);
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

const PUBLIC_KEY_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISSUER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;
const RFC3339_SECONDS_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const SIGNATURE_BASE64_PATTERN = /^[A-Za-z0-9+/]{86}==$/;
const SINGLE_LINE_PATTERN = /^[^\r\n]+$/;

const ALLOWED_ATTESTATION_KEYS = new Set<string>([
  "version",
  "domain",
  "cluster",
  "issuerId",
  "decisionId",
  "commitmentAddress",
  "learnerWallet",
  "cohortAddress",
  "cohortId",
  "courseId",
  "policyVersion",
  "rubricVersion",
  "outcome",
  "reason",
  "evaluatedAt",
  "issuedAt",
  "expiresAt",
]);

export function encodeBase58(bytes: Uint8Array): string {
  const digits = [0];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < digits.length; i += 1) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  for (const byte of bytes) {
    if (byte === 0) digits.push(0);
    else break;
  }
  return digits
    .reverse()
    .map((digit) => BASE58_ALPHABET[digit])
    .join("");
}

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

export function isValidBase58Ed25519PublicKey(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const decoded = decodeBase58(input);
  return decoded !== null && decoded.length === 32;
}

export function isValidB2bIssuerId(input: unknown): input is string {
  return typeof input === "string" && ISSUER_ID_PATTERN.test(input);
}

export function isValidB2bUuid(input: unknown): input is string {
  return typeof input === "string" && UUID_PATTERN.test(input);
}

export function createEd25519PrivateKeyFromSeed(seed32: Uint8Array): KeyObject {
  if (seed32.length !== 32) {
    throw new Error(`Ed25519 seed must be 32 bytes, received ${seed32.length}.`);
  }
  return createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seed32)]),
    format: "der",
    type: "pkcs8",
  });
}

export function createDeterministicEd25519Keypair(label: string): {
  privateKey: KeyObject;
  publicKeyBase58: string;
} {
  const seed = createHash("sha256").update(label, "utf8").digest();
  const privateKey = createEd25519PrivateKeyFromSeed(seed);
  return {
    privateKey,
    publicKeyBase58: deriveEd25519PublicKeyBase58(privateKey),
  };
}

export function deriveEd25519PublicKeyBase58(privateKey: KeyObject | Uint8Array | string): string {
  const keyObj = resolvePrivateKeyObject(privateKey);
  const publicKey = createPublicKey(keyObj);
  const spki = publicKey.export({ format: "der", type: "spki" });
  const rawPub = spki.subarray(spki.length - 32);
  return encodeBase58(rawPub);
}

function resolvePrivateKeyObject(input: KeyObject | Uint8Array | string): KeyObject {
  if (typeof input === "string") {
    return createPrivateKey(input);
  }
  if (input instanceof Uint8Array) {
    return createEd25519PrivateKeyFromSeed(input);
  }
  return input;
}

export function serializeB2bAttestationCanonical(attestation: B2bAttestationPayload): string {
  return [
    attestation.domain,
    `version:${attestation.version}`,
    `cluster:${attestation.cluster}`,
    `issuerId:${attestation.issuerId}`,
    `decisionId:${attestation.decisionId}`,
    `commitmentAddress:${attestation.commitmentAddress}`,
    `learnerWallet:${attestation.learnerWallet}`,
    `cohortAddress:${attestation.cohortAddress}`,
    `cohortId:${attestation.cohortId}`,
    `courseId:${attestation.courseId}`,
    `policyVersion:${attestation.policyVersion}`,
    `rubricVersion:${attestation.rubricVersion}`,
    `outcome:${attestation.outcome}`,
    `reason:${attestation.reason}`,
    `evaluatedAt:${attestation.evaluatedAt}`,
    `issuedAt:${attestation.issuedAt}`,
    `expiresAt:${attestation.expiresAt}`,
  ].join("\n");
}

export function hashB2bAttestation(attestation: B2bAttestationPayload): string {
  return createHash("sha256")
    .update(serializeB2bAttestationCanonical(attestation), "utf8")
    .digest("hex");
}

export function signB2bAttestation(
  attestation: B2bAttestationPayload,
  privateKey: KeyObject | Uint8Array | string,
): { signature: string; canonicalHash: string } {
  const canonical = serializeB2bAttestationCanonical(attestation);
  const keyObj = resolvePrivateKeyObject(privateKey);
  const signature = sign(null, Buffer.from(canonical, "utf8"), keyObj).toString("base64");
  const canonicalHash = createHash("sha256").update(canonical, "utf8").digest("hex");
  return { signature, canonicalHash };
}

export function verifyB2bAttestationSignature(
  attestation: B2bAttestationPayload,
  signatureBase64: string,
  publicKeyBase58: string,
): boolean {
  if (!SIGNATURE_BASE64_PATTERN.test(signatureBase64)) return false;
  const rawPub = decodeBase58(publicKeyBase58);
  if (rawPub?.length !== 32) return false;
  const sigBytes = Buffer.from(signatureBase64, "base64");
  if (sigBytes.length !== 64) return false;

  try {
    const spki = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(rawPub)]);
    const keyObj = createPublicKey({ key: spki, format: "der", type: "spki" });
    const canonical = serializeB2bAttestationCanonical(attestation);
    return verify(null, Buffer.from(canonical, "utf8"), keyObj, sigBytes);
  } catch {
    return false;
  }
}

export function parseRfc3339Seconds(input: unknown): number | null {
  if (typeof input !== "string" || !RFC3339_SECONDS_PATTERN.test(input)) {
    return null;
  }
  const ms = Date.parse(input);
  if (!Number.isFinite(ms)) return null;
  const roundTrip = new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  if (roundTrip !== input) return null;
  return Math.floor(ms / 1000);
}

export function validateB2bAttestationPayload(
  raw: unknown,
): { ok: true; value: B2bAttestationPayload } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, message: "attestation must be a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_ATTESTATION_KEYS.has(key)) {
      return { ok: false, message: `Unknown attestation property: ${key}.` };
    }
  }

  if (obj.version !== B2B_ATTESTATION_VERSION) {
    return { ok: false, message: 'attestation.version must be "1".' };
  }
  if (obj.domain !== B2B_ATTESTATION_DOMAIN) {
    return { ok: false, message: `attestation.domain must be "${B2B_ATTESTATION_DOMAIN}".` };
  }
  if (obj.cluster !== "devnet" && obj.cluster !== "localnet") {
    return { ok: false, message: 'attestation.cluster must be "devnet" or "localnet".' };
  }
  if (typeof obj.issuerId !== "string" || !ISSUER_ID_PATTERN.test(obj.issuerId)) {
    return { ok: false, message: "attestation.issuerId is invalid." };
  }
  if (typeof obj.decisionId !== "string" || !UUID_PATTERN.test(obj.decisionId)) {
    return { ok: false, message: "attestation.decisionId must be a valid UUID." };
  }
  if (!isValidBase58Ed25519PublicKey(obj.commitmentAddress)) {
    return { ok: false, message: "attestation.commitmentAddress must be a valid Solana public key." };
  }
  if (!isValidBase58Ed25519PublicKey(obj.learnerWallet)) {
    return { ok: false, message: "attestation.learnerWallet must be a valid Solana public key." };
  }
  if (!isValidBase58Ed25519PublicKey(obj.cohortAddress)) {
    return { ok: false, message: "attestation.cohortAddress must be a valid Solana public key." };
  }
  if (typeof obj.cohortId !== "string" || !UUID_PATTERN.test(obj.cohortId)) {
    return { ok: false, message: "attestation.cohortId must be a valid UUID." };
  }
  if (typeof obj.courseId !== "string" || !UUID_PATTERN.test(obj.courseId)) {
    return { ok: false, message: "attestation.courseId must be a valid UUID." };
  }
  if (obj.policyVersion !== "v1" && obj.policyVersion !== "v2") {
    return { ok: false, message: 'attestation.policyVersion must be "v1" or "v2".' };
  }
  if (
    typeof obj.rubricVersion !== "string" ||
    obj.rubricVersion.length < 1 ||
    obj.rubricVersion.length > 64 ||
    !SINGLE_LINE_PATTERN.test(obj.rubricVersion)
  ) {
    return { ok: false, message: "attestation.rubricVersion must be a single-line string (1..64 chars)." };
  }
  if (obj.outcome !== "PASS" && obj.outcome !== "PROVISIONAL_FAIL") {
    return { ok: false, message: 'attestation.outcome must be "PASS" or "PROVISIONAL_FAIL".' };
  }
  if (
    typeof obj.reason !== "string" ||
    obj.reason.length < 1 ||
    obj.reason.length > 240 ||
    !SINGLE_LINE_PATTERN.test(obj.reason)
  ) {
    return { ok: false, message: "attestation.reason must be a single-line string (1..240 chars)." };
  }
  if (parseRfc3339Seconds(obj.evaluatedAt) === null) {
    return { ok: false, message: "attestation.evaluatedAt must be UTC RFC 3339 seconds." };
  }
  if (parseRfc3339Seconds(obj.issuedAt) === null) {
    return { ok: false, message: "attestation.issuedAt must be UTC RFC 3339 seconds." };
  }
  if (parseRfc3339Seconds(obj.expiresAt) === null) {
    return { ok: false, message: "attestation.expiresAt must be UTC RFC 3339 seconds." };
  }

  return {
    ok: true,
    value: {
      version: obj.version,
      domain: obj.domain,
      cluster: obj.cluster,
      issuerId: obj.issuerId,
      decisionId: obj.decisionId,
      commitmentAddress: obj.commitmentAddress,
      learnerWallet: obj.learnerWallet,
      cohortAddress: obj.cohortAddress,
      cohortId: obj.cohortId,
      courseId: obj.courseId,
      policyVersion: obj.policyVersion,
      rubricVersion: obj.rubricVersion,
      outcome: obj.outcome,
      reason: obj.reason,
      evaluatedAt: obj.evaluatedAt as string,
      issuedAt: obj.issuedAt as string,
      expiresAt: obj.expiresAt as string,
    },
  };
}

export function parseB2bAttestationRequest(
  raw: unknown,
): { ok: true; value: B2bAttestationSubmissionRequest } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key !== "attestation" && key !== "signature") {
      return { ok: false, message: `Unknown request property: ${key}.` };
    }
  }
  if (typeof obj.signature !== "string" || !SIGNATURE_BASE64_PATTERN.test(obj.signature)) {
    return { ok: false, message: "signature must be a valid 64-byte base64 Ed25519 signature." };
  }
  const parsedPayload = validateB2bAttestationPayload(obj.attestation);
  if (!parsedPayload.ok) {
    return parsedPayload;
  }
  return {
    ok: true,
    value: {
      attestation: parsedPayload.value,
      signature: obj.signature,
    },
  };
}
