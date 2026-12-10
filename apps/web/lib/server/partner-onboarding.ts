import { createHash, randomBytes, randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import type { components } from "../generated/phase-a";
import type { B2bIssuerRecord } from "./b2b-verifier";
import {
  generateSessionToken,
  hashSessionToken,
  isValidSolanaPublicKey,
  isValidUuid,
  toRfc3339Seconds,
} from "./crypto";
import { apiError, apiJson, getClientIp } from "./http";
import {
  PARTNER_SESSION_TTL_SECONDS,
  type PartnerConsoleStore,
  type PartnerOrganizationRecord,
  type PartnerRouteDeps,
  buildPartnerMeFromOrg,
  buildPartnerSessionCookie,
  checkPartnerOrigin,
  hashPartnerPassword,
  loadPartnerDeps,
  normalizePartnerEmail,
  requireActivePartnerOrganization,
} from "./partner-console";

if (typeof window !== "undefined") {
  throw new Error("apps/web/lib/server/partner-onboarding.ts is server-only.");
}

type Schemas = components["schemas"];
export type PartnerRegisterResponse = Schemas["PartnerRegisterResponse"];
export type PartnerApiKeyResponse = Schemas["PartnerApiKeyResponse"];

export function slugifyOrganizationName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base.length >= 3 ? base : `org-${base || "partner"}`;
}

function isValidHttpsUrl(raw: string): boolean {
  if (raw.length > 2048 || !raw.startsWith("https://")) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function orgFromEnvIssuer(issuer: B2bIssuerRecord): PartnerOrganizationRecord {
  return {
    issuerId: issuer.issuerId,
    organizationName: issuer.label || issuer.issuerId,
    description: "",
    websiteUrl: null,
    status: issuer.status,
    signingPublicKey: issuer.publicKey || null,
    apiKeyPrefix: null,
    hasApiKey: true,
    allowedClusters: [...issuer.allowedClusters],
    allowedCohortAddresses: [...issuer.allowedCohortAddresses],
    allowedCourseIds: [...issuer.allowedCourseIds],
    allowedPolicyVersions: [...issuer.allowedPolicyVersions],
    rejectionReason: null,
    revokedAt: issuer.revokedAt,
  };
}

async function resolveUniqueIssuerSlug(
  store: PartnerConsoleStore,
  deps: PartnerRouteDeps,
  organizationName: string,
): Promise<string> {
  const base = slugifyOrganizationName(organizationName);
  const existsInEnv = deps.registry.getIssuer(base) !== null;
  const existsInDb = (await store.findOrganization(base)) !== null;
  if (!existsInEnv && !existsInDb) return base;

  for (let i = 0; i < 6; i += 1) {
    const suffix = randomBytes(2).toString("hex");
    const candidate = `${base.slice(0, 58)}-${suffix}`;
    if (!deps.registry.getIssuer(candidate) && !(await store.findOrganization(candidate))) {
      return candidate;
    }
  }
  return `${base.slice(0, 54)}-${randomBytes(4).toString("hex")}`;
}

export async function respondToPartnerRegister(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadPartnerDeps(injected);
  if (!deps) {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "The partner console is temporarily unavailable.");
  }
  const originCheck = checkPartnerOrigin(request, deps);
  if (!originCheck.ok) {
    return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError(400, "BAD_REQUEST", "Request body must be an object.");
  }
  const allowedKeys = new Set(["email", "password", "organizationName", "description", "websiteUrl"]);
  for (const key of Object.keys(body)) {
    if (!allowedKeys.has(key)) {
      return apiError(400, "BAD_REQUEST", `Unknown request property: ${key}.`);
    }
  }

  const raw = body as {
    email?: unknown;
    password?: unknown;
    organizationName?: unknown;
    description?: unknown;
    websiteUrl?: unknown;
  };
  const email = normalizePartnerEmail(raw.email);
  if (!email) {
    return apiError(400, "BAD_REQUEST", "Enter a valid work email address.");
  }
  if (typeof raw.password !== "string" || raw.password.length < 8 || raw.password.length > 128) {
    return apiError(400, "BAD_REQUEST", "Password must be between 8 and 128 characters.");
  }
  const organizationName =
    typeof raw.organizationName === "string" ? raw.organizationName.trim() : "";
  if (organizationName.length < 2 || organizationName.length > 80) {
    return apiError(400, "BAD_REQUEST", "Organization name must be between 2 and 80 characters.");
  }
  const description = typeof raw.description === "string" ? raw.description.trim() : "";
  if (description.length > 400) {
    return apiError(400, "BAD_REQUEST", "Description must be 400 characters or fewer.");
  }
  let websiteUrl: string | null = null;
  if (raw.websiteUrl !== undefined && raw.websiteUrl !== null && raw.websiteUrl !== "") {
    if (typeof raw.websiteUrl !== "string" || !isValidHttpsUrl(raw.websiteUrl.trim())) {
      return apiError(400, "BAD_REQUEST", "Website URL must start with https://.");
    }
    websiteUrl = raw.websiteUrl.trim();
  }

  try {
    const ip = getClientIp(request.headers);
    if (!(await deps.rateLimiter.hit(`partner:register:ip:${ip}`, 10, 60))) {
      return apiError(429, "RATE_LIMITED", "Too many registration attempts. Wait a minute and try again.");
    }

    const existingUser = await deps.store.findUserByEmail(email);
    if (existingUser) {
      return apiError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "An account with this email already exists. Sign in instead.",
      );
    }

    const issuerId = await resolveUniqueIssuerSlug(deps.store, deps, organizationName);
    const userId = randomUUID();
    const passwordHash = hashPartnerPassword(raw.password);
    const now = deps.now?.() ?? new Date();

    const created = await deps.store.registerOrganizationAndUser({
      issuerId,
      organizationName,
      description,
      websiteUrl,
      userId,
      email,
      passwordHash,
      displayName: organizationName,
    });
    if (!created.ok) {
      return apiError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "An account with this email already exists. Sign in instead.",
      );
    }

    const token = generateSessionToken();
    await deps.store.insertSession({
      id: randomUUID(),
      tokenHash: hashSessionToken(token, deps.sessionSecret),
      issuerId,
      publicKey: null,
      userId,
      email,
      expiresAt: new Date(now.getTime() + PARTNER_SESSION_TTL_SECONDS * 1000),
    });
    await deps.store.recordSignIn({
      issuerId,
      publicKey: null,
      userId,
      email,
      ipHash: createHash("sha256")
        .update(`${deps.sessionSecret}:ip:${ip}`, "utf8")
        .digest("hex"),
      at: now,
    });

    const responseBody: PartnerRegisterResponse = {
      issuerId,
      organizationName,
      email,
      status: "PENDING_APPROVAL",
    };
    return apiJson(responseBody, 201, {
      "Set-Cookie": buildPartnerSessionCookie(
        token,
        PARTNER_SESSION_TTL_SECONDS,
        originCheck.origin.startsWith("https://"),
      ),
    });
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "Could not complete registration. Try again.");
  }
}

export async function respondToPartnerUpdateSigningKey(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadPartnerDeps(injected);
  if (!deps) {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "The partner console is temporarily unavailable.");
  }
  const active = await requireActivePartnerOrganization(request, deps);
  if (active instanceof NextResponse) return active;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError(400, "BAD_REQUEST", "Request body must be an object.");
  }
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "signingPublicKey") {
    return apiError(400, "BAD_REQUEST", "Request body must contain only signingPublicKey.");
  }
  const signingPublicKey = (body as { signingPublicKey: unknown }).signingPublicKey;
  if (!isValidSolanaPublicKey(signingPublicKey)) {
    return apiError(400, "BAD_REQUEST", "signingPublicKey must be a valid Base58 Ed25519 public key.");
  }

  try {
    const updated = await deps.store.updateOrganizationSigningKey(
      active.org.issuerId,
      signingPublicKey,
      active.org,
    );
    return apiJson(buildPartnerMeFromOrg(updated, deps.cluster, active.email), 200);
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "Could not save signing public key.");
  }
}

export async function respondToPartnerRotateApiKey(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadPartnerDeps(injected);
  if (!deps) {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "The partner console is temporarily unavailable.");
  }
  const active = await requireActivePartnerOrganization(request, deps);
  if (active instanceof NextResponse) return active;

  const rawKey = `lki_live_${randomBytes(24).toString("base64url")}`;
  const apiKeyPrefix = rawKey.slice(0, 14);
  const apiKeyHash = createHash("sha256").update(rawKey, "utf8").digest("hex");
  const now = deps.now?.() ?? new Date();

  try {
    await deps.store.updateOrganizationApiKey(
      active.org.issuerId,
      apiKeyHash,
      apiKeyPrefix,
      active.org,
    );
    const body: PartnerApiKeyResponse = {
      apiKey: rawKey,
      apiKeyPrefix,
      rotatedAt: toRfc3339Seconds(now),
    };
    return apiJson(body, 200);
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "Could not generate a new API key.");
  }
}

export async function respondToPartnerUpdatePolicy(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadPartnerDeps(injected);
  if (!deps) {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "The partner console is temporarily unavailable.");
  }
  const active = await requireActivePartnerOrganization(request, deps);
  if (active instanceof NextResponse) return active;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError(400, "BAD_REQUEST", "Request body must be an object.");
  }
  for (const key of Object.keys(body)) {
    if (key !== "cohortAddress" && key !== "courseId" && key !== "policyVersion") {
      return apiError(400, "BAD_REQUEST", `Unknown request property: ${key}.`);
    }
  }
  const { cohortAddress, courseId, policyVersion } = body as {
    cohortAddress?: unknown;
    courseId?: unknown;
    policyVersion?: unknown;
  };
  if (!isValidSolanaPublicKey(cohortAddress)) {
    return apiError(400, "BAD_REQUEST", "cohortAddress must be a valid Solana public key.");
  }
  if (!isValidUuid(courseId)) {
    return apiError(400, "BAD_REQUEST", "courseId must be a valid UUID.");
  }
  const resolvedVersion: "v1" | "v2" =
    policyVersion === "v1" || policyVersion === "v2" ? policyVersion : "v2";

  try {
    const updated = await deps.store.addOrganizationPolicyScope(
      active.org.issuerId,
      { cohortAddress, courseId, policyVersion: resolvedVersion },
      active.org,
    );
    return apiJson(buildPartnerMeFromOrg(updated, deps.cluster, active.email), 200);
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "Could not save commitment policy binding.");
  }
}
