import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { Pool } from "pg";
import type { B2bAttestationStatusResponse } from "../b2b/attestation";
import { isValidB2bIssuerId, isValidB2bUuid } from "../b2b/attestation";
import type { components } from "../generated/phase-a";
import { PostgresB2bIssuerRegistry } from "./b2b-issuer-store";
import {
  type B2bIssuerRecord,
  type B2bIssuerRegistry,
  PostgresB2bAttestationStore,
  parseB2bIssuerRegistryFromEnv,
} from "./b2b-verifier";
import { getServerConfig } from "./config";
import {
  generateSessionToken,
  hashSessionToken,
  isValidSignatureBase64,
  isValidSolanaPublicKey,
  isValidUuid,
  toRfc3339Seconds,
  verifySolanaEd25519Signature,
} from "./crypto";
import { getDbPool } from "./db";
import {
  type ApiErrorCode,
  PostgresRateLimitStore,
  type RateLimitStore,
  apiError,
  apiJson,
  getClientIp,
  normalizeOrigin,
  verifyBrowserOrigin,
} from "./http";
import { type ChainClient, ChainUnavailableError, SolanaChainClient } from "./solana";

if (typeof window !== "undefined") {
  throw new Error("apps/web/lib/server/partner-console.ts is server-only.");
}

export const PARTNER_SESSION_COOKIE_NAME = "lockin_partner_session";
export const PARTNER_CONSOLE_DOMAIN = "lock-in.partner.console.v1";
export const PARTNER_SESSION_TTL_SECONDS = 8 * 60 * 60;
export const PARTNER_CHALLENGE_TTL_SECONDS = 5 * 60;
export const PARTNER_LIST_DEFAULT_LIMIT = 50;
export const PARTNER_LIST_MAX_LIMIT = 100;

type Schemas = components["schemas"];
export type PartnerChallengeResponse = Schemas["PartnerChallenge"];
export type PartnerEmailSessionResponse = Schemas["PartnerEmailSession"];
export type PartnerMeResponse = Schemas["PartnerMe"];
export type PartnerAttestationListResponse = Schemas["PartnerAttestationList"];
export type PartnerAttestationListItem = Schemas["PartnerAttestationListItem"];
export type PartnerAttestationDetailResponse = Schemas["PartnerAttestationDetail"];
export type PartnerCommitmentView = Schemas["PartnerCommitmentView"];
type TxStatus = "PENDING" | "CONFIRMED" | "FAILED";

export interface StoredPartnerChallenge {
  id: string;
  issuerId: string;
  publicKey: string;
  origin: string;
  message: string;
  expiresAt: Date;
}

export type PartnerOrganizationStatus =
  | "PENDING_APPROVAL"
  | "ACTIVE"
  | "REJECTED"
  | "REVOKED";

export interface PartnerOrganizationRecord {
  issuerId: string;
  organizationName: string;
  description: string;
  websiteUrl: string | null;
  status: PartnerOrganizationStatus;
  signingPublicKey: string | null;
  apiKeyPrefix: string | null;
  hasApiKey: boolean;
  allowedClusters: ("devnet" | "localnet")[];
  allowedCohortAddresses: string[];
  allowedCourseIds: string[];
  allowedPolicyVersions: ("v1" | "v2")[];
  rejectionReason: string | null;
  revokedAt: string | null;
}

export interface PartnerUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  issuerId: string;
  displayName: string | null;
  status: "ACTIVE" | "DISABLED";
}

export interface StoredPartnerSession {
  issuerId: string;
  publicKey: string | null;
  userId?: string | null;
  email?: string | null;
  expiresAt: Date;
}

export interface PartnerListQuery {
  status: TxStatus | null;
  cohortAddress: string | null;
  limit: number;
  cursor: { createdAt: string; decisionId: string } | null;
}

export interface PartnerListPage {
  items: PartnerAttestationListItem[];
  nextCursor: { createdAt: string; decisionId: string } | null;
  counts: { all: number; PENDING: number; CONFIRMED: number; FAILED: number };
}

export interface PartnerConsoleStore {
  insertChallenge(challenge: StoredPartnerChallenge): Promise<void>;
  consumeChallenge(challengeId: string, now: Date): Promise<StoredPartnerChallenge | null>;
  findUserByEmail(email: string): Promise<PartnerUserRecord | null>;
  findUserById(userId: string): Promise<PartnerUserRecord | null>;
  findOrganization(issuerId: string): Promise<PartnerOrganizationRecord | null>;
  registerOrganizationAndUser(params: {
    issuerId: string;
    organizationName: string;
    description: string;
    websiteUrl: string | null;
    userId: string;
    email: string;
    passwordHash: string;
    displayName: string;
  }): Promise<{ ok: true } | { ok: false; reason: "EMAIL_EXISTS" }>;
  updateOrganizationSigningKey(
    issuerId: string,
    signingPublicKey: string,
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<PartnerOrganizationRecord>;
  updateOrganizationApiKey(
    issuerId: string,
    apiKeyHash: string,
    apiKeyPrefix: string,
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<void>;
  addOrganizationPolicyScope(
    issuerId: string,
    policy: { cohortAddress: string; courseId: string; policyVersion: "v1" | "v2" },
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<PartnerOrganizationRecord>;
  insertSession(session: StoredPartnerSession & { id: string; tokenHash: string }): Promise<void>;
  findActiveSession(tokenHash: string, now: Date): Promise<StoredPartnerSession | null>;
  revokeSession(tokenHash: string, now: Date): Promise<void>;
  recordSignIn(entry: {
    issuerId: string;
    publicKey: string | null;
    userId?: string | null;
    email?: string | null;
    ipHash: string;
    at: Date;
  }): Promise<void>;
  listAttestations(issuerId: string, query: PartnerListQuery): Promise<PartnerListPage>;
  getAttestation(issuerId: string, decisionId: string): Promise<B2bAttestationStatusResponse | null>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function normalizePartnerEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    return null;
  }
  return normalized;
}

export function hashPartnerPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  }).toString("hex");
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyPartnerPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || !salt || !expectedHex) {
    return false;
  }
  try {
    const expected = Buffer.from(expectedHex, "hex");
    if (expected.length === 0) return false;
    const derived = scryptSync(password, salt, expected.length, { N: n, r, p });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

const DUMMY_PASSWORD_HASH = hashPartnerPassword("lock-in-dummy-password-timing-pad");

const CURSOR_TS_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

export function encodePartnerCursor(cursor: { createdAt: string; decisionId: string }): string {
  return Buffer.from(`${cursor.createdAt}|${cursor.decisionId}`, "utf8").toString("base64url");
}

export function decodePartnerCursor(raw: string): { createdAt: string; decisionId: string } | null {
  if (raw.length === 0 || raw.length > 128 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const decoded = Buffer.from(raw, "base64url").toString("utf8");
  const [createdAt, decisionId, ...rest] = decoded.split("|");
  if (rest.length > 0 || !createdAt || !decisionId) return null;
  if (!CURSOR_TS_PATTERN.test(createdAt) || !isValidUuid(decisionId)) return null;
  return { createdAt, decisionId };
}

function toListItem(row: {
  decisionId: string;
  learnerWallet: string;
  courseId: string;
  cohortAddress: string;
  outcome: "PASS" | "PROVISIONAL_FAIL";
  txStatus: TxStatus;
  errorCode: PartnerAttestationListItem["errorCode"];
  recordedAt: Date;
  updatedAt: Date;
}): PartnerAttestationListItem {
  return {
    decisionId: row.decisionId,
    learnerWallet: row.learnerWallet,
    courseId: row.courseId,
    cohortAddress: row.cohortAddress,
    outcome: row.outcome,
    txStatus: row.txStatus,
    errorCode: row.txStatus === "FAILED" ? row.errorCode : null,
    recordedAt: toRfc3339Seconds(row.recordedAt),
    updatedAt: toRfc3339Seconds(row.updatedAt),
  };
}

export class PostgresPartnerConsoleStore implements PartnerConsoleStore {
  constructor(private readonly pool: Pool) {}

  async insertChallenge(challenge: StoredPartnerChallenge): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO partner_auth_challenges (id, issuer_id, public_key, origin, message, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [
        challenge.id,
        challenge.issuerId,
        challenge.publicKey,
        challenge.origin,
        challenge.message,
        challenge.expiresAt.toISOString(),
      ],
    );
  }

  async consumeChallenge(challengeId: string, now: Date): Promise<StoredPartnerChallenge | null> {
    const result = await this.pool.query<{
      id: string;
      issuer_id: string;
      public_key: string;
      origin: string;
      message: string;
      expires_at: Date | string;
    }>(
      `
      UPDATE partner_auth_challenges
      SET consumed_at = $2
      WHERE id = $1 AND consumed_at IS NULL AND expires_at > $2
      RETURNING id, issuer_id, public_key, origin, message, expires_at
      `,
      [challengeId, now.toISOString()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      issuerId: row.issuer_id,
      publicKey: row.public_key,
      origin: row.origin,
      message: row.message,
      expiresAt: new Date(row.expires_at),
    };
  }

  async findUserByEmail(email: string): Promise<PartnerUserRecord | null> {
    const result = await this.pool.query<{
      id: string;
      email: string;
      password_hash: string;
      issuer_id: string;
      display_name: string | null;
      status: "ACTIVE" | "DISABLED";
    }>(
      `
      SELECT id, email, password_hash, issuer_id, display_name, status
      FROM partner_users
      WHERE email = $1
      LIMIT 1
      `,
      [email],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      issuerId: row.issuer_id,
      displayName: row.display_name,
      status: row.status,
    };
  }

  async findUserById(userId: string): Promise<PartnerUserRecord | null> {
    const result = await this.pool.query<{
      id: string;
      email: string;
      password_hash: string;
      issuer_id: string;
      display_name: string | null;
      status: "ACTIVE" | "DISABLED";
    }>(
      `
      SELECT id, email, password_hash, issuer_id, display_name, status
      FROM partner_users
      WHERE id = $1
      LIMIT 1
      `,
      [userId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      issuerId: row.issuer_id,
      displayName: row.display_name,
      status: row.status,
    };
  }

  async findOrganization(issuerId: string): Promise<PartnerOrganizationRecord | null> {
    const result = await this.pool.query<{
      issuer_id: string;
      organization_name: string;
      description: string;
      website_url: string | null;
      status: PartnerOrganizationStatus;
      signing_public_key: string | null;
      api_key_hash: string | null;
      api_key_prefix: string | null;
      allowed_clusters: ("devnet" | "localnet")[];
      allowed_cohort_addresses: string[];
      allowed_course_ids: string[];
      allowed_policy_versions: ("v1" | "v2")[];
      rejection_reason: string | null;
      revoked_at: Date | string | null;
    }>(
      `
      SELECT
        issuer_id, organization_name, description, website_url, status,
        signing_public_key, api_key_hash, api_key_prefix,
        allowed_clusters, allowed_cohort_addresses, allowed_course_ids, allowed_policy_versions,
        rejection_reason, revoked_at
      FROM b2b_issuers
      WHERE issuer_id = $1
      LIMIT 1
      `,
      [issuerId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      issuerId: row.issuer_id,
      organizationName: row.organization_name,
      description: row.description,
      websiteUrl: row.website_url,
      status: row.status,
      signingPublicKey: row.signing_public_key,
      apiKeyPrefix: row.api_key_prefix,
      hasApiKey: Boolean(row.api_key_hash),
      allowedClusters: row.allowed_clusters ?? ["devnet"],
      allowedCohortAddresses: row.allowed_cohort_addresses ?? [],
      allowedCourseIds: row.allowed_course_ids ?? [],
      allowedPolicyVersions: row.allowed_policy_versions ?? ["v2"],
      rejectionReason: row.rejection_reason,
      revokedAt: row.revoked_at ? toRfc3339Seconds(new Date(row.revoked_at)) : null,
    };
  }

  async registerOrganizationAndUser(params: {
    issuerId: string;
    organizationName: string;
    description: string;
    websiteUrl: string | null;
    userId: string;
    email: string;
    passwordHash: string;
    displayName: string;
  }): Promise<{ ok: true } | { ok: false; reason: "EMAIL_EXISTS" }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `
        INSERT INTO b2b_issuers (
          issuer_id, organization_name, description, website_url, status
        )
        VALUES ($1, $2, $3, $4, 'PENDING_APPROVAL')
        `,
        [params.issuerId, params.organizationName, params.description, params.websiteUrl],
      );
      await client.query(
        `
        INSERT INTO partner_users (id, email, password_hash, issuer_id, display_name, status)
        VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
        `,
        [
          params.userId,
          params.email,
          params.passwordHash,
          params.issuerId,
          params.displayName,
        ],
      );
      await client.query("COMMIT");
      return { ok: true };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if ((error as { code?: string }).code === "23505") {
        return { ok: false, reason: "EMAIL_EXISTS" };
      }
      throw error;
    } finally {
      client.release();
    }
  }

  private async ensureOrgRow(issuerId: string, seedOrg?: PartnerOrganizationRecord): Promise<void> {
    if (!seedOrg) return;
    await this.pool.query(
      `
      INSERT INTO b2b_issuers (
        issuer_id, organization_name, description, website_url, status,
        signing_public_key, allowed_clusters, allowed_cohort_addresses,
        allowed_course_ids, allowed_policy_versions
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8::text[], $9::text[], $10::text[])
      ON CONFLICT (issuer_id) DO NOTHING
      `,
      [
        issuerId,
        seedOrg.organizationName,
        seedOrg.description,
        seedOrg.websiteUrl,
        seedOrg.status,
        seedOrg.signingPublicKey,
        seedOrg.allowedClusters,
        seedOrg.allowedCohortAddresses,
        seedOrg.allowedCourseIds,
        seedOrg.allowedPolicyVersions,
      ],
    );
  }

  async updateOrganizationSigningKey(
    issuerId: string,
    signingPublicKey: string,
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<PartnerOrganizationRecord> {
    await this.ensureOrgRow(issuerId, seedOrg);
    await this.pool.query(
      `
      UPDATE b2b_issuers
      SET signing_public_key = $2, updated_at = NOW()
      WHERE issuer_id = $1
      `,
      [issuerId, signingPublicKey],
    );
    const updated = await this.findOrganization(issuerId);
    if (!updated) throw new Error(`Organization not found: ${issuerId}`);
    return updated;
  }

  async updateOrganizationApiKey(
    issuerId: string,
    apiKeyHash: string,
    apiKeyPrefix: string,
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<void> {
    await this.ensureOrgRow(issuerId, seedOrg);
    await this.pool.query(
      `
      UPDATE b2b_issuers
      SET api_key_hash = $2, api_key_prefix = $3, updated_at = NOW()
      WHERE issuer_id = $1
      `,
      [issuerId, apiKeyHash, apiKeyPrefix],
    );
  }

  async addOrganizationPolicyScope(
    issuerId: string,
    policy: { cohortAddress: string; courseId: string; policyVersion: "v1" | "v2" },
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<PartnerOrganizationRecord> {
    await this.ensureOrgRow(issuerId, seedOrg);
    await this.pool.query(
      `
      UPDATE b2b_issuers
      SET allowed_cohort_addresses = CASE
            WHEN $2 = ANY(allowed_cohort_addresses) THEN allowed_cohort_addresses
            ELSE array_append(allowed_cohort_addresses, $2)
          END,
          allowed_course_ids = CASE
            WHEN $3::text = ANY(allowed_course_ids) THEN allowed_course_ids
            ELSE array_append(allowed_course_ids, $3::text)
          END,
          allowed_policy_versions = CASE
            WHEN $4 = ANY(allowed_policy_versions) THEN allowed_policy_versions
            ELSE array_append(allowed_policy_versions, $4)
          END,
          updated_at = NOW()
      WHERE issuer_id = $1
      `,
      [issuerId, policy.cohortAddress, policy.courseId, policy.policyVersion],
    );
    const updated = await this.findOrganization(issuerId);
    if (!updated) throw new Error(`Organization not found: ${issuerId}`);
    return updated;
  }

  async insertSession(
    session: StoredPartnerSession & { id: string; tokenHash: string },
  ): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO partner_sessions (id, token_hash, issuer_id, public_key, user_id, email, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [
        session.id,
        session.tokenHash,
        session.issuerId,
        session.publicKey,
        session.userId ?? null,
        session.email ?? null,
        session.expiresAt.toISOString(),
      ],
    );
  }

  async findActiveSession(tokenHash: string, now: Date): Promise<StoredPartnerSession | null> {
    const result = await this.pool.query<{
      issuer_id: string;
      public_key: string | null;
      user_id: string | null;
      email: string | null;
      expires_at: Date | string;
    }>(
      `
      SELECT issuer_id, public_key, user_id, email, expires_at
      FROM partner_sessions
      WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2
      LIMIT 1
      `,
      [tokenHash, now.toISOString()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      issuerId: row.issuer_id,
      publicKey: row.public_key,
      userId: row.user_id,
      email: row.email,
      expiresAt: new Date(row.expires_at),
    };
  }

  async revokeSession(tokenHash: string, now: Date): Promise<void> {
    await this.pool.query(
      "UPDATE partner_sessions SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL",
      [tokenHash, now.toISOString()],
    );
  }

  async recordSignIn(entry: {
    issuerId: string;
    publicKey: string | null;
    userId?: string | null;
    email?: string | null;
    ipHash: string;
    at: Date;
  }): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO partner_sign_ins (id, issuer_id, public_key, user_id, email, ip_hash, signed_in_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [
        randomUUID(),
        entry.issuerId,
        entry.publicKey,
        entry.userId ?? null,
        entry.email ?? null,
        entry.ipHash,
        entry.at.toISOString(),
      ],
    );
  }

  async listAttestations(issuerId: string, query: PartnerListQuery): Promise<PartnerListPage> {
    const rows = await this.pool.query<{
      decision_id: string;
      learner_wallet: string;
      course_id: string;
      cohort_address: string;
      outcome: "PASS" | "PROVISIONAL_FAIL";
      tx_status: TxStatus;
      error_code: PartnerAttestationListItem["errorCode"];
      created_at: Date | string;
      updated_at: Date | string;
      cursor_ts: string;
    }>(
      `
      SELECT
        a.decision_id,
        a.learner_wallet,
        a.course_id,
        a.cohort_address,
        a.outcome,
        rd.tx_status,
        a.error_code,
        a.created_at,
        COALESCE(rd.updated_at, rd.created_at) AS updated_at,
        to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_ts
      FROM b2b_attestations AS a
      JOIN review_decisions AS rd ON rd.id = a.review_decision_id
      WHERE a.issuer_id = $1
        AND ($2::text IS NULL OR rd.tx_status = $2::text)
        AND ($3::text IS NULL OR a.cohort_address = $3::text)
        AND (
          $4::timestamptz IS NULL
          OR (a.created_at, a.decision_id) < ($4::timestamptz, $5::uuid)
        )
      ORDER BY a.created_at DESC, a.decision_id DESC
      LIMIT $6
      `,
      [
        issuerId,
        query.status,
        query.cohortAddress,
        query.cursor?.createdAt ?? null,
        query.cursor?.decisionId ?? null,
        query.limit + 1,
      ],
    );

    const counts = await this.pool.query<{ tx_status: TxStatus; n: number }>(
      `
      SELECT rd.tx_status, COUNT(*)::int AS n
      FROM b2b_attestations AS a
      JOIN review_decisions AS rd ON rd.id = a.review_decision_id
      WHERE a.issuer_id = $1
        AND ($2::text IS NULL OR a.cohort_address = $2::text)
      GROUP BY rd.tx_status
      `,
      [issuerId, query.cohortAddress],
    );

    const page = rows.rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map((row) =>
        toListItem({
          decisionId: row.decision_id,
          learnerWallet: row.learner_wallet,
          courseId: row.course_id,
          cohortAddress: row.cohort_address,
          outcome: row.outcome,
          txStatus: row.tx_status,
          errorCode: row.error_code,
          recordedAt: new Date(row.created_at),
          updatedAt: new Date(row.updated_at),
        }),
      ),
      nextCursor:
        rows.rows.length > query.limit && last
          ? { createdAt: last.cursor_ts, decisionId: last.decision_id }
          : null,
      counts: tallyCounts(counts.rows.map((row) => ({ status: row.tx_status, n: row.n }))),
    };
  }

  async getAttestation(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bAttestationStatusResponse | null> {
    return new PostgresB2bAttestationStore(this.pool).getAttestationStatus(issuerId, decisionId);
  }
}

function tallyCounts(entries: { status: TxStatus; n: number }[]): PartnerListPage["counts"] {
  const counts = { all: 0, PENDING: 0, CONFIRMED: 0, FAILED: 0 };
  for (const { status, n } of entries) {
    counts[status] += n;
    counts.all += n;
  }
  return counts;
}

export class MemoryPartnerConsoleStore implements PartnerConsoleStore {
  readonly organizations = new Map<string, PartnerOrganizationRecord>();
  readonly apiKeyHashes = new Map<string, string>();
  readonly users = new Map<string, PartnerUserRecord>();
  readonly challenges = new Map<string, StoredPartnerChallenge & { consumedAt: Date | null }>();
  readonly sessions = new Map<string, StoredPartnerSession & { revokedAt: Date | null }>();
  readonly signIns: {
    issuerId: string;
    publicKey: string | null;
    userId?: string | null;
    email?: string | null;
    ipHash: string;
    at: Date;
  }[] = [];
  readonly attestations: B2bAttestationStatusResponse[] = [];

  seedOrganization(org: PartnerOrganizationRecord): void {
    this.organizations.set(org.issuerId, {
      ...org,
      allowedClusters: [...org.allowedClusters],
      allowedCohortAddresses: [...org.allowedCohortAddresses],
      allowedCourseIds: [...org.allowedCourseIds],
      allowedPolicyVersions: [...org.allowedPolicyVersions],
    });
  }

  seedUser(user: PartnerUserRecord): void {
    this.users.set(user.email.toLowerCase(), { ...user, email: user.email.toLowerCase() });
  }

  async findOrganization(issuerId: string): Promise<PartnerOrganizationRecord | null> {
    const org = this.organizations.get(issuerId);
    return org
      ? {
          ...org,
          allowedClusters: [...org.allowedClusters],
          allowedCohortAddresses: [...org.allowedCohortAddresses],
          allowedCourseIds: [...org.allowedCourseIds],
          allowedPolicyVersions: [...org.allowedPolicyVersions],
        }
      : null;
  }

  async registerOrganizationAndUser(params: {
    issuerId: string;
    organizationName: string;
    description: string;
    websiteUrl: string | null;
    userId: string;
    email: string;
    passwordHash: string;
    displayName: string;
  }): Promise<{ ok: true } | { ok: false; reason: "EMAIL_EXISTS" }> {
    const email = params.email.toLowerCase();
    if (this.users.has(email)) {
      return { ok: false, reason: "EMAIL_EXISTS" };
    }
    this.organizations.set(params.issuerId, {
      issuerId: params.issuerId,
      organizationName: params.organizationName,
      description: params.description,
      websiteUrl: params.websiteUrl,
      status: "PENDING_APPROVAL",
      signingPublicKey: null,
      apiKeyPrefix: null,
      hasApiKey: false,
      allowedClusters: ["devnet"],
      allowedCohortAddresses: [],
      allowedCourseIds: [],
      allowedPolicyVersions: ["v2"],
      rejectionReason: null,
      revokedAt: null,
    });
    this.users.set(email, {
      id: params.userId,
      email,
      passwordHash: params.passwordHash,
      issuerId: params.issuerId,
      displayName: params.displayName,
      status: "ACTIVE",
    });
    return { ok: true };
  }

  async updateOrganizationSigningKey(
    issuerId: string,
    signingPublicKey: string,
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<PartnerOrganizationRecord> {
    const current = this.organizations.get(issuerId) ?? seedOrg;
    if (!current) throw new Error(`Organization not found: ${issuerId}`);
    const next: PartnerOrganizationRecord = { ...current, signingPublicKey };
    this.organizations.set(issuerId, next);
    return { ...next };
  }

  async updateOrganizationApiKey(
    issuerId: string,
    apiKeyHash: string,
    apiKeyPrefix: string,
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<void> {
    const current = this.organizations.get(issuerId) ?? seedOrg;
    if (!current) throw new Error(`Organization not found: ${issuerId}`);
    this.apiKeyHashes.set(issuerId, apiKeyHash);
    this.organizations.set(issuerId, { ...current, apiKeyPrefix, hasApiKey: true });
  }

  async addOrganizationPolicyScope(
    issuerId: string,
    policy: { cohortAddress: string; courseId: string; policyVersion: "v1" | "v2" },
    seedOrg?: PartnerOrganizationRecord,
  ): Promise<PartnerOrganizationRecord> {
    const current = this.organizations.get(issuerId) ?? seedOrg;
    if (!current) throw new Error(`Organization not found: ${issuerId}`);
    const next: PartnerOrganizationRecord = {
      ...current,
      allowedCohortAddresses: Array.from(
        new Set([...current.allowedCohortAddresses, policy.cohortAddress]),
      ),
      allowedCourseIds: Array.from(new Set([...current.allowedCourseIds, policy.courseId])),
      allowedPolicyVersions: Array.from(
        new Set([...current.allowedPolicyVersions, policy.policyVersion]),
      ),
    };
    this.organizations.set(issuerId, next);
    return { ...next };
  }

  async findUserByEmail(email: string): Promise<PartnerUserRecord | null> {
    const user = this.users.get(email.toLowerCase());
    return user ? { ...user } : null;
  }

  async findUserById(userId: string): Promise<PartnerUserRecord | null> {
    for (const user of this.users.values()) {
      if (user.id === userId) return { ...user };
    }
    return null;
  }

  async insertChallenge(challenge: StoredPartnerChallenge): Promise<void> {
    this.challenges.set(challenge.id, { ...challenge, consumedAt: null });
  }

  async consumeChallenge(challengeId: string, now: Date): Promise<StoredPartnerChallenge | null> {
    const existing = this.challenges.get(challengeId);
    if (!existing || existing.consumedAt || existing.expiresAt.getTime() <= now.getTime()) {
      return null;
    }
    this.challenges.set(challengeId, { ...existing, consumedAt: now });
    const { consumedAt: _consumed, ...challenge } = existing;
    return challenge;
  }

  async insertSession(
    session: StoredPartnerSession & { id: string; tokenHash: string },
  ): Promise<void> {
    this.sessions.set(session.tokenHash, {
      issuerId: session.issuerId,
      publicKey: session.publicKey,
      userId: session.userId ?? null,
      email: session.email ?? null,
      expiresAt: session.expiresAt,
      revokedAt: null,
    });
  }

  async findActiveSession(tokenHash: string, now: Date): Promise<StoredPartnerSession | null> {
    const existing = this.sessions.get(tokenHash);
    if (!existing || existing.revokedAt || existing.expiresAt.getTime() <= now.getTime()) {
      return null;
    }
    return {
      issuerId: existing.issuerId,
      publicKey: existing.publicKey,
      userId: existing.userId ?? null,
      email: existing.email ?? null,
      expiresAt: existing.expiresAt,
    };
  }

  async revokeSession(tokenHash: string, now: Date): Promise<void> {
    const existing = this.sessions.get(tokenHash);
    if (existing && !existing.revokedAt) {
      this.sessions.set(tokenHash, { ...existing, revokedAt: now });
    }
  }

  async recordSignIn(entry: {
    issuerId: string;
    publicKey: string | null;
    userId?: string | null;
    email?: string | null;
    ipHash: string;
    at: Date;
  }): Promise<void> {
    this.signIns.push(entry);
  }

  async listAttestations(issuerId: string, query: PartnerListQuery): Promise<PartnerListPage> {
    const scoped = this.attestations.filter(
      (row) =>
        row.issuerId === issuerId &&
        (query.cohortAddress === null || row.cohortAddress === query.cohortAddress),
    );
    const sorted = scoped
      .filter((row) => query.status === null || row.txStatus === query.status)
      .sort((a, b) =>
        a.recordedAt === b.recordedAt
          ? b.decisionId.localeCompare(a.decisionId)
          : b.recordedAt.localeCompare(a.recordedAt),
      )
      .filter((row) => {
        if (!query.cursor) return true;
        const cursorTs = toRfc3339Seconds(new Date(query.cursor.createdAt));
        return (
          row.recordedAt < cursorTs ||
          (row.recordedAt === cursorTs && row.decisionId < query.cursor.decisionId)
        );
      });
    const page = sorted.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map((row) =>
        toListItem({
          ...row,
          recordedAt: new Date(row.recordedAt),
          updatedAt: new Date(row.updatedAt),
        }),
      ),
      nextCursor:
        sorted.length > query.limit && last
          ? { createdAt: last.recordedAt, decisionId: last.decisionId }
          : null,
      counts: tallyCounts(scoped.map((row) => ({ status: row.txStatus, n: 1 }))),
    };
  }

  async getAttestation(
    issuerId: string,
    decisionId: string,
  ): Promise<B2bAttestationStatusResponse | null> {
    return (
      this.attestations.find((row) => row.issuerId === issuerId && row.decisionId === decisionId) ??
      null
    );
  }
}

export function buildPartnerChallengeMessage(params: {
  origin: string;
  cluster: "devnet";
  issuerId: string;
  publicKey: string;
  challengeId: string;
  expiresAt: Date;
}): string {
  return [
    "Lock-In Protocol Console Sign-In",
    `Domain: ${PARTNER_CONSOLE_DOMAIN}`,
    `Origin: ${params.origin}`,
    `Cluster: ${params.cluster}`,
    `Issuer: ${params.issuerId}`,
    `Console key: ${params.publicKey}`,
    `Challenge: ${params.challengeId}`,
    `Expires: ${toRfc3339Seconds(params.expiresAt)}`,
  ].join("\n");
}

export function buildPartnerSessionCookie(
  token: string,
  maxAgeSeconds: number,
  isHttps: boolean,
): string {
  const parts = [
    `${PARTNER_SESSION_COOKIE_NAME}=${token}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export function extractPartnerSessionToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const segment of cookieHeader.split(";")) {
    const trimmed = segment.trim();
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    if (trimmed.slice(0, eqIndex).trim() === PARTNER_SESSION_COOKIE_NAME) {
      const value = trimmed.slice(eqIndex + 1).trim();
      return value.length > 0 ? value : null;
    }
  }
  return null;
}

/**
 * Console keys that may sign in. The attestation signing key is always excluded, even if a
 * registry entry lists it, so a console session never shares a key with result submission.
 */
function consoleKeysOf(issuer: B2bIssuerRecord): string[] {
  return Array.isArray(issuer.consoleKeys)
    ? issuer.consoleKeys.filter(
        (key) => isValidSolanaPublicKey(key) && key !== issuer.publicKey,
      )
    : [];
}

function isSignInAllowed(issuer: B2bIssuerRecord | null, publicKey: string): boolean {
  return issuer !== null && issuer.status === "ACTIVE" && consoleKeysOf(issuer).includes(publicKey);
}

type Failure = { ok: false; status: number; code: ApiErrorCode; message: string };
type Success<T> = { ok: true; status: number; data: T; headers?: Record<string, string> };
export type PartnerResult<T> = Success<T> | Failure;

function fail(status: number, code: ApiErrorCode, message: string): Failure {
  return { ok: false, status, code, message };
}

export interface PartnerConsoleOptions {
  origin: string;
  cluster: "devnet";
  sessionSecret: string;
  now?: Date;
}

export async function issuePartnerChallenge(
  store: PartnerConsoleStore,
  registry: B2bIssuerRegistry,
  input: unknown,
  options: PartnerConsoleOptions,
): Promise<PartnerResult<PartnerChallengeResponse>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail(400, "BAD_REQUEST", "Request body must be an object.");
  }
  const keys = Object.keys(input).sort();
  if (keys.length !== 2 || keys[0] !== "issuerId" || keys[1] !== "publicKey") {
    return fail(400, "BAD_REQUEST", "Request body must contain only issuerId and publicKey.");
  }
  const { issuerId, publicKey } = input as { issuerId: unknown; publicKey: unknown };
  if (!isValidB2bIssuerId(issuerId)) {
    return fail(400, "BAD_REQUEST", "issuerId must be 3 to 64 lowercase letters, digits, or hyphens.");
  }
  if (!isValidSolanaPublicKey(publicKey)) {
    return fail(400, "BAD_REQUEST", "publicKey must be a valid Base58 Solana public key.");
  }

  const issuer = await registry.getIssuer(issuerId);
  if (!issuer) {
    return fail(403, "ISSUER_NOT_REGISTERED", "This issuer is not registered with Lock-In.");
  }
  if (issuer.status !== "ACTIVE") {
    return fail(403, "ISSUER_REVOKED", "This issuer has been revoked.");
  }
  if (publicKey === issuer.publicKey) {
    return fail(
      403,
      "ISSUER_NOT_REGISTERED",
      "The attestation signing key cannot sign in to the console. Use a separate console key.",
    );
  }
  if (!consoleKeysOf(issuer).includes(publicKey)) {
    return fail(403, "ISSUER_NOT_REGISTERED", "This key is not a registered console key for the issuer.");
  }

  const now = options.now ?? new Date();
  const expiresAt = new Date(now.getTime() + PARTNER_CHALLENGE_TTL_SECONDS * 1000);
  const challengeId = randomUUID();
  const message = buildPartnerChallengeMessage({
    origin: options.origin,
    cluster: options.cluster,
    issuerId,
    publicKey,
    challengeId,
    expiresAt,
  });
  await store.insertChallenge({
    id: challengeId,
    issuerId,
    publicKey,
    origin: options.origin,
    message,
    expiresAt,
  });
  return {
    ok: true,
    status: 201,
    data: { challengeId, message, expiresAt: toRfc3339Seconds(expiresAt) },
  };
}

export async function createPartnerSession(
  store: PartnerConsoleStore,
  registry: B2bIssuerRegistry,
  input: unknown,
  options: PartnerConsoleOptions & { clientIp: string },
): Promise<PartnerResult<{ issuerId: string }>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail(400, "BAD_REQUEST", "Request body must be an object.");
  }
  const keys = Object.keys(input).sort();
  if (keys.length !== 2 || keys[0] !== "challengeId" || keys[1] !== "signature") {
    return fail(400, "BAD_REQUEST", "Request body must contain only challengeId and signature.");
  }
  const { challengeId, signature } = input as { challengeId: unknown; signature: unknown };
  if (!isValidUuid(challengeId) || !isValidSignatureBase64(signature)) {
    return fail(400, "BAD_REQUEST", "Provide a valid challengeId UUID and 64-byte base64 signature.");
  }

  const now = options.now ?? new Date();
  const challenge = await store.consumeChallenge(challengeId, now);
  if (!challenge || challenge.origin !== options.origin) {
    return fail(401, "CHALLENGE_INVALID", "The sign-in challenge is invalid, expired, or already used.");
  }
  if (!verifySolanaEd25519Signature(challenge.publicKey, challenge.message, signature)) {
    return fail(401, "CHALLENGE_INVALID", "The console key signature did not verify.");
  }
  const issuer = await registry.getIssuer(challenge.issuerId);
  if (!isSignInAllowed(issuer, challenge.publicKey)) {
    return fail(401, "CHALLENGE_INVALID", "This console key is no longer allowed for the issuer.");
  }

  const token = generateSessionToken();
  await store.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(token, options.sessionSecret),
    issuerId: challenge.issuerId,
    publicKey: challenge.publicKey,
    expiresAt: new Date(now.getTime() + PARTNER_SESSION_TTL_SECONDS * 1000),
  });
  await store.recordSignIn({
    issuerId: challenge.issuerId,
    publicKey: challenge.publicKey,
    ipHash: createHash("sha256")
      .update(`${options.sessionSecret}:ip:${options.clientIp}`, "utf8")
      .digest("hex"),
    at: now,
  });

  return {
    ok: true,
    status: 200,
    data: { issuerId: challenge.issuerId },
    headers: {
      "Set-Cookie": buildPartnerSessionCookie(
        token,
        PARTNER_SESSION_TTL_SECONDS,
        options.origin.startsWith("https://"),
      ),
    },
  };
}

async function lookupOrganization(
  store: PartnerConsoleStore,
  registry: B2bIssuerRegistry,
  issuerId: string,
): Promise<PartnerOrganizationRecord | null> {
  const fromDb = await store.findOrganization(issuerId);
  if (fromDb) return fromDb;
  const fromEnv = await registry.getIssuer(issuerId);
  if (!fromEnv) return null;
  return {
    issuerId: fromEnv.issuerId,
    organizationName: fromEnv.label || fromEnv.issuerId,
    description: "",
    websiteUrl: null,
    status: fromEnv.status,
    signingPublicKey: fromEnv.publicKey || null,
    apiKeyPrefix: null,
    hasApiKey: true,
    allowedClusters: [...fromEnv.allowedClusters],
    allowedCohortAddresses: [...fromEnv.allowedCohortAddresses],
    allowedCourseIds: [...fromEnv.allowedCourseIds],
    allowedPolicyVersions: [...fromEnv.allowedPolicyVersions],
    rejectionReason: null,
    revokedAt: fromEnv.revokedAt,
  };
}

function orgToIssuerRecord(org: PartnerOrganizationRecord): B2bIssuerRecord {
  return {
    issuerId: org.issuerId,
    label: org.organizationName,
    publicKey: org.signingPublicKey ?? "",
    status: org.status === "ACTIVE" ? "ACTIVE" : "REVOKED",
    revokedAt: org.revokedAt,
    allowedClusters: [...org.allowedClusters],
    allowedCohortAddresses: [...org.allowedCohortAddresses],
    allowedCourseIds: [...org.allowedCourseIds],
    allowedPolicyVersions: [...org.allowedPolicyVersions],
  };
}

export async function createPartnerEmailSession(
  store: PartnerConsoleStore,
  registry: B2bIssuerRegistry,
  input: unknown,
  options: PartnerConsoleOptions & { clientIp: string },
): Promise<PartnerResult<PartnerEmailSessionResponse>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail(400, "BAD_REQUEST", "Request body must be an object.");
  }
  const keys = Object.keys(input).sort();
  if (keys.length !== 2 || keys[0] !== "email" || keys[1] !== "password") {
    return fail(400, "BAD_REQUEST", "Request body must contain only email and password.");
  }
  const { email: rawEmail, password } = input as { email: unknown; password: unknown };
  const email = normalizePartnerEmail(rawEmail);
  if (!email) {
    return fail(400, "BAD_REQUEST", "Enter a valid email address.");
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return fail(400, "BAD_REQUEST", "Password must be between 8 and 128 characters.");
  }

  const user = await store.findUserByEmail(email);
  const passwordValid = verifyPartnerPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (user?.status !== "ACTIVE" || !passwordValid) {
    return fail(401, "UNAUTHENTICATED", "Invalid email or password.");
  }

  const org = await lookupOrganization(store, registry, user.issuerId);
  if (!org) {
    return fail(401, "UNAUTHENTICATED", "Invalid email or password.");
  }
  if (org.status === "REVOKED") {
    return fail(403, "ISSUER_REVOKED", "This issuer has been revoked.");
  }

  const now = options.now ?? new Date();
  const token = generateSessionToken();
  await store.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(token, options.sessionSecret),
    issuerId: user.issuerId,
    publicKey: null,
    userId: user.id,
    email: user.email,
    expiresAt: new Date(now.getTime() + PARTNER_SESSION_TTL_SECONDS * 1000),
  });
  await store.recordSignIn({
    issuerId: user.issuerId,
    publicKey: null,
    userId: user.id,
    email: user.email,
    ipHash: createHash("sha256")
      .update(`${options.sessionSecret}:ip:${options.clientIp}`, "utf8")
      .digest("hex"),
    at: now,
  });

  return {
    ok: true,
    status: 200,
    data: { issuerId: user.issuerId, email: user.email },
    headers: {
      "Set-Cookie": buildPartnerSessionCookie(
        token,
        PARTNER_SESSION_TTL_SECONDS,
        options.origin.startsWith("https://"),
      ),
    },
  };
}

/** Resolves the session to its organization + optional email, rejecting revoked issuers, disabled users, and removed keys. */
export async function resolvePartnerSessionContext(
  store: PartnerConsoleStore,
  registry: B2bIssuerRegistry,
  cookieHeader: string | null,
  sessionSecret: string,
  now: Date = new Date(),
): Promise<{ org: PartnerOrganizationRecord; issuer: B2bIssuerRecord; email: string | null } | null> {
  const token = extractPartnerSessionToken(cookieHeader);
  if (!token) return null;
  const tokenHash = hashSessionToken(token, sessionSecret);
  const session = await store.findActiveSession(tokenHash, now);
  if (!session) return null;
  const org = await lookupOrganization(store, registry, session.issuerId);
  if (!org || org.status === "REVOKED") {
    await store.revokeSession(tokenHash, now);
    return null;
  }
  if (session.userId) {
    const user = await store.findUserById(session.userId);
    if (user?.status !== "ACTIVE" || user.issuerId !== session.issuerId) {
      await store.revokeSession(tokenHash, now);
      return null;
    }
    return { org, issuer: orgToIssuerRecord(org), email: user.email };
  }
  const envIssuer = await registry.getIssuer(session.issuerId);
  if (!session.publicKey || !envIssuer || !isSignInAllowed(envIssuer, session.publicKey)) {
    await store.revokeSession(tokenHash, now);
    return null;
  }
  return { org, issuer: envIssuer, email: null };
}

/** Resolves the session to its active issuer, rejecting revoked/inactive issuers and removed console keys. */
export async function resolvePartnerSession(
  store: PartnerConsoleStore,
  registry: B2bIssuerRegistry,
  cookieHeader: string | null,
  sessionSecret: string,
  now: Date = new Date(),
): Promise<B2bIssuerRecord | null> {
  const resolved = await resolvePartnerSessionContext(store, registry, cookieHeader, sessionSecret, now);
  if (resolved?.org.status !== "ACTIVE") return null;
  return resolved.issuer;
}

export function buildPartnerMeFromOrg(
  org: PartnerOrganizationRecord,
  cluster: "devnet",
  email: string | null = null,
): PartnerMeResponse {
  const hasSigningKey = Boolean(org.signingPublicKey);
  const hasPolicy = org.allowedCohortAddresses.length > 0 && org.allowedCourseIds.length > 0;
  return {
    issuerId: org.issuerId,
    label: org.organizationName,
    ...(email ? { email } : {}),
    description: org.description || null,
    websiteUrl: org.websiteUrl,
    rejectionReason: org.status === "REJECTED" ? org.rejectionReason : null,
    status: org.status,
    cluster,
    cohortAddresses: [...org.allowedCohortAddresses],
    courseIds: [...org.allowedCourseIds],
    setup: {
      hasSigningKey,
      signingPublicKey: org.signingPublicKey,
      hasApiKey: org.hasApiKey,
      apiKeyPrefix: org.apiKeyPrefix,
      hasPolicy,
      isComplete: org.status === "ACTIVE" && hasSigningKey && org.hasApiKey && hasPolicy,
    },
  };
}

export function buildPartnerMe(
  issuer: B2bIssuerRecord,
  cluster: "devnet",
  email: string | null = null,
): PartnerMeResponse {
  return buildPartnerMeFromOrg(
    {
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
    },
    cluster,
    email,
  );
}

export function parsePartnerListQuery(
  params: URLSearchParams,
): { ok: true; query: PartnerListQuery } | Failure {
  const allowed = new Set(["status", "cohortAddress", "limit", "cursor"]);
  for (const key of params.keys()) {
    if (!allowed.has(key)) return fail(400, "BAD_REQUEST", `Unknown query parameter: ${key}.`);
  }
  const status = params.get("status");
  if (status !== null && status !== "PENDING" && status !== "CONFIRMED" && status !== "FAILED") {
    return fail(400, "BAD_REQUEST", "status must be PENDING, CONFIRMED, or FAILED.");
  }
  const cohortAddress = params.get("cohortAddress");
  if (cohortAddress !== null && !isValidSolanaPublicKey(cohortAddress)) {
    return fail(400, "BAD_REQUEST", "cohortAddress must be a valid Solana public key.");
  }
  const rawLimit = params.get("limit");
  let limit = PARTNER_LIST_DEFAULT_LIMIT;
  if (rawLimit !== null) {
    if (!/^\d{1,3}$/.test(rawLimit)) {
      return fail(400, "BAD_REQUEST", `limit must be an integer from 1 to ${PARTNER_LIST_MAX_LIMIT}.`);
    }
    limit = Number(rawLimit);
    if (limit < 1 || limit > PARTNER_LIST_MAX_LIMIT) {
      return fail(400, "BAD_REQUEST", `limit must be an integer from 1 to ${PARTNER_LIST_MAX_LIMIT}.`);
    }
  }
  const rawCursor = params.get("cursor");
  const cursor = rawCursor === null ? null : decodePartnerCursor(rawCursor);
  if (rawCursor !== null && cursor === null) {
    return fail(400, "BAD_REQUEST", "cursor is invalid. Start again from the first page.");
  }
  return { ok: true, query: { status, cohortAddress, limit, cursor } };
}

export async function listPartnerAttestations(
  store: PartnerConsoleStore,
  issuer: B2bIssuerRecord,
  query: PartnerListQuery,
): Promise<PartnerAttestationListResponse> {
  const page = await store.listAttestations(issuer.issuerId, query);
  return {
    items: page.items,
    nextCursor: page.nextCursor ? encodePartnerCursor(page.nextCursor) : null,
    counts: page.counts,
  };
}

function explorerUrl(kind: "address" | "tx", value: string, cluster: "devnet"): string {
  return `https://explorer.solana.com/${kind}/${value}?cluster=${cluster}`;
}

function unixToRfc3339(value: number | null): string | null {
  return value === null ? null : toRfc3339Seconds(new Date(value * 1000));
}

/**
 * Reads the commitment from chain for a partner's attestation. Returns null when the
 * account is not found at the recorded address; throws when the chain cannot be read.
 */
export async function readPartnerCommitment(
  chainClient: ChainClient,
  attestation: B2bAttestationStatusResponse,
  cluster: "devnet",
): Promise<PartnerCommitmentView | null> {
  const { commitment } = await chainClient.getPermitAndCommitment(
    attestation.cohortAddress,
    attestation.learnerWallet,
    true,
  );
  if (!commitment || commitment.address !== attestation.commitmentAddress) return null;

  let fixedReward: PartnerCommitmentView["fixedReward"] = null;
  if (chainClient.getFixedRewardReceipt) {
    const receipt = await chainClient.getFixedRewardReceipt(commitment.address);
    if (receipt) {
      // Same projection as Learn: settledAt also marks release of an unused reservation.
      let status: NonNullable<PartnerCommitmentView["fixedReward"]>["status"] = "RESERVED";
      if (receipt.settledAt !== null) {
        if (commitment.state !== "SETTLED" || !commitment.outcome) {
          throw new ChainUnavailableError("Fixed reward settlement does not match the commitment.");
        }
        status = commitment.outcome === "PASS" ? "PAID" : "RELEASED";
      }
      fixedReward = { amount: receipt.amount.toString(), status };
    }
  }

  return {
    address: commitment.address,
    state: commitment.state,
    outcome: commitment.outcome,
    principal: commitment.principal.toString(),
    funds: commitment.funds
      ? { refund: commitment.funds.refund.toString(), slash: commitment.funds.slash.toString() }
      : null,
    fixedReward,
    cutoffAt: unixToRfc3339(commitment.cutoffAt) as string,
    reviewDueAt: unixToRfc3339(commitment.reviewDueAt) as string,
    finalizedAt: unixToRfc3339(commitment.finalizedAt),
    settledAt: unixToRfc3339(commitment.settledAt),
    explorer: {
      commitment: explorerUrl("address", commitment.address, cluster),
      decisionTx: attestation.txSignature
        ? explorerUrl("tx", attestation.txSignature, cluster)
        : null,
    },
  };
}

export interface PartnerRouteDeps {
  store: PartnerConsoleStore;
  registry: B2bIssuerRegistry;
  rateLimiter: RateLimitStore;
  chainClient: ChainClient;
  protocolOrigin: string;
  cluster: "devnet";
  sessionSecret: string;
  now?: () => Date;
}

export function getProtocolOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return normalizeOrigin((env.LOCKIN_PROTOCOL_ORIGIN ?? "http://localhost:3001").trim());
}

function buildLivePartnerDeps(): PartnerRouteDeps | null {
  const config = getServerConfig();
  if (!config.databaseUrl || !config.sessionSecret) return null;
  const pool = getDbPool();
  return {
    store: new PostgresPartnerConsoleStore(pool),
    registry: new PostgresB2bIssuerRegistry(
      pool, parseB2bIssuerRegistryFromEnv(process.env.LOCKIN_B2B_ISSUER_REGISTRY_JSON),
    ),
    rateLimiter: new PostgresRateLimitStore(pool),
    chainClient: new SolanaChainClient(config.rpcUrl, config.programId),
    protocolOrigin: getProtocolOrigin(),
    cluster: config.cluster,
    sessionSecret: config.sessionSecret,
  };
}

function unavailable(message = "The partner console is temporarily unavailable.") {
  return apiError(503, "TEMPORARILY_UNAVAILABLE", message);
}

export function loadPartnerDeps(injected?: PartnerRouteDeps): PartnerRouteDeps | null {
  if (injected) return injected;
  try {
    return buildLivePartnerDeps();
  } catch {
    return null;
  }
}

export function checkPartnerOrigin(request: NextRequest, deps: PartnerRouteDeps) {
  return verifyBrowserOrigin(request.headers, deps.protocolOrigin);
}

function loadDeps(injected?: PartnerRouteDeps): PartnerRouteDeps | null {
  return loadPartnerDeps(injected);
}

function checkOrigin(request: NextRequest, deps: PartnerRouteDeps) {
  return checkPartnerOrigin(request, deps);
}

async function readJson(request: NextRequest): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
}

async function requireSessionContext(
  request: NextRequest,
  deps: PartnerRouteDeps,
): Promise<{ org: PartnerOrganizationRecord; issuer: B2bIssuerRecord; email: string | null } | NextResponse> {
  const originCheck = checkOrigin(request, deps);
  if (!originCheck.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  const resolved = await resolvePartnerSessionContext(
    deps.store,
    deps.registry,
    request.headers.get("cookie"),
    deps.sessionSecret,
    deps.now?.() ?? new Date(),
  );
  if (!resolved) {
    return apiError(401, "UNAUTHENTICATED", "Sign in to the console to continue.");
  }
  return resolved;
}

export async function requireActivePartnerOrganization(
  request: NextRequest,
  deps: PartnerRouteDeps,
): Promise<{ org: PartnerOrganizationRecord; issuer: B2bIssuerRecord; email: string | null } | NextResponse> {
  const resolved = await requireSessionContext(request, deps);
  if (resolved instanceof NextResponse) return resolved;
  if (resolved.org.status !== "ACTIVE") {
    return apiError(
      403,
      "ISSUER_NOT_ACTIVE",
      "Your organization must be approved by the Lock-In team before using this endpoint.",
    );
  }
  return resolved;
}

async function requireIssuer(
  request: NextRequest,
  deps: PartnerRouteDeps,
): Promise<B2bIssuerRecord | NextResponse> {
  const resolved = await requireActivePartnerOrganization(request, deps);
  return resolved instanceof NextResponse ? resolved : resolved.issuer;
}

export async function respondToPartnerEmailLogin(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  const originCheck = checkOrigin(request, deps);
  if (!originCheck.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  const parsed = await readJson(request);
  if (!parsed.ok) return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");

  try {
    const ip = getClientIp(request.headers);
    const rawEmail =
      parsed.body && typeof parsed.body === "object" && "email" in parsed.body
        ? normalizePartnerEmail((parsed.body as { email: unknown }).email)
        : null;
    const emailHash = createHash("sha256")
      .update(`${deps.sessionSecret}:email:${rawEmail ?? "invalid"}`, "utf8")
      .digest("hex")
      .slice(0, 32);
    const ipAllowed = await deps.rateLimiter.hit(`partner:login:ip:${ip}`, 20, 60);
    const emailAllowed = await deps.rateLimiter.hit(`partner:login:email:${emailHash}`, 10, 60);
    if (!ipAllowed || !emailAllowed) {
      return apiError(429, "RATE_LIMITED", "Too many sign-in attempts. Wait a minute and try again.");
    }
    const result = await createPartnerEmailSession(deps.store, deps.registry, parsed.body, {
      origin: originCheck.origin,
      cluster: deps.cluster,
      sessionSecret: deps.sessionSecret,
      clientIp: ip,
      now: deps.now?.(),
    });
    if (!result.ok) return apiError(result.status, result.code, result.message);
    return apiJson(result.data, result.status, result.headers);
  } catch {
    return unavailable();
  }
}

export async function respondToPartnerChallenge(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  const originCheck = checkOrigin(request, deps);
  if (!originCheck.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  const parsed = await readJson(request);
  if (!parsed.ok) return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");

  try {
    const ip = getClientIp(request.headers);
    const issuerKey =
      parsed.body && typeof parsed.body === "object" && "issuerId" in parsed.body
        ? String((parsed.body as { issuerId: unknown }).issuerId).slice(0, 64)
        : "none";
    const ipAllowed = await deps.rateLimiter.hit(`partner:challenge:ip:${ip}`, 20, 60);
    const issuerAllowed = await deps.rateLimiter.hit(`partner:challenge:issuer:${issuerKey}`, 20, 60);
    if (!ipAllowed || !issuerAllowed) {
      return apiError(429, "RATE_LIMITED", "Too many sign-in attempts. Wait a minute and try again.");
    }
    const result = await issuePartnerChallenge(deps.store, deps.registry, parsed.body, {
      origin: originCheck.origin,
      cluster: deps.cluster,
      sessionSecret: deps.sessionSecret,
      now: deps.now?.(),
    });
    if (!result.ok) return apiError(result.status, result.code, result.message);
    return apiJson(result.data, result.status, result.headers);
  } catch {
    return unavailable();
  }
}

export async function respondToPartnerSessionCreate(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  const originCheck = checkOrigin(request, deps);
  if (!originCheck.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  const parsed = await readJson(request);
  if (!parsed.ok) return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");

  try {
    const ip = getClientIp(request.headers);
    if (!(await deps.rateLimiter.hit(`partner:session:ip:${ip}`, 30, 60))) {
      return apiError(429, "RATE_LIMITED", "Too many sign-in attempts. Wait a minute and try again.");
    }
    const result = await createPartnerSession(deps.store, deps.registry, parsed.body, {
      origin: originCheck.origin,
      cluster: deps.cluster,
      sessionSecret: deps.sessionSecret,
      clientIp: ip,
      now: deps.now?.(),
    });
    if (!result.ok) return apiError(result.status, result.code, result.message);
    return apiJson(result.data, result.status, result.headers);
  } catch {
    return unavailable();
  }
}

export async function respondToPartnerSessionDelete(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  const originCheck = checkOrigin(request, deps);
  if (!originCheck.ok) return apiError(400, "BAD_REQUEST", "Request origin is not allowed.");
  const isHttps = originCheck.origin.startsWith("https://");
  const token = extractPartnerSessionToken(request.headers.get("cookie"));
  try {
    if (token) {
      await deps.store.revokeSession(
        hashSessionToken(token, deps.sessionSecret),
        deps.now?.() ?? new Date(),
      );
    }
  } catch {
    return unavailable();
  }
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Cache-Control": "no-store",
      "Set-Cookie": buildPartnerSessionCookie("", 0, isHttps),
    },
  });
}

export async function respondToPartnerMe(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  try {
    const resolved = await requireSessionContext(request, deps);
    if (resolved instanceof NextResponse) return resolved;
    return apiJson(buildPartnerMeFromOrg(resolved.org, deps.cluster, resolved.email), 200);
  } catch {
    return unavailable();
  }
}

export async function respondToPartnerAttestationList(
  request: NextRequest,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  try {
    const issuer = await requireIssuer(request, deps);
    if (issuer instanceof NextResponse) return issuer;
    const parsed = parsePartnerListQuery(request.nextUrl.searchParams);
    if (!parsed.ok) return apiError(parsed.status, parsed.code, parsed.message);
    return apiJson(await listPartnerAttestations(deps.store, issuer, parsed.query), 200);
  } catch {
    return unavailable("Results could not be loaded. Nothing has changed.");
  }
}

export async function respondToPartnerAttestationDetail(
  request: NextRequest,
  decisionId: string,
  injected?: PartnerRouteDeps,
): Promise<NextResponse> {
  const deps = loadDeps(injected);
  if (!deps) return unavailable();
  let issuer: B2bIssuerRecord | NextResponse;
  try {
    issuer = await requireIssuer(request, deps);
  } catch {
    return unavailable();
  }
  if (issuer instanceof NextResponse) return issuer;
  if (!isValidB2bUuid(decisionId)) {
    return apiError(404, "ATTESTATION_NOT_FOUND", "No result with this decision ID was found.");
  }

  let attestation: B2bAttestationStatusResponse | null;
  try {
    attestation = await deps.store.getAttestation(issuer.issuerId, decisionId);
  } catch {
    return unavailable("The result could not be loaded. Nothing has changed.");
  }
  if (!attestation) {
    return apiError(404, "ATTESTATION_NOT_FOUND", "No result with this decision ID was found.");
  }

  let commitment: PartnerCommitmentView | null;
  try {
    commitment = await readPartnerCommitment(deps.chainClient, attestation, deps.cluster);
  } catch {
    return unavailable("Solana Devnet could not be read. Nothing has changed.");
  }

  const body: PartnerAttestationDetailResponse = { attestation, commitment };
  return apiJson(body, 200);
}
