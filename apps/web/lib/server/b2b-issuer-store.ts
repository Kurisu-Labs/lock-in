import type { Pool } from "pg";
import type { B2bIssuerRecord, B2bIssuerRegistry } from "./b2b-verifier";

export type IssuerStatus = "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "REVOKED";

export interface StoredIssuer {
  issuer_id: string;
  organization_name: string;
  description: string | null;
  status: IssuerStatus;
  signing_public_key: string | null;
  api_key_hash: string | null;
  allowed_clusters: B2bIssuerRecord["allowedClusters"] | null;
  allowed_cohort_addresses: string[] | null;
  allowed_course_ids: string[] | null;
  allowed_policy_versions: B2bIssuerRecord["allowedPolicyVersions"] | null;
  revoked_at: Date | null;
}

const registryColumns = `
  issuer_id, organization_name, description, status, signing_public_key, api_key_hash,
  allowed_clusters, allowed_cohort_addresses, allowed_course_ids,
  allowed_policy_versions, revoked_at
`;

function issuerTableMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "42P01";
}

export async function listStoredIssuers(db: Pick<Pool, "query">): Promise<StoredIssuer[] | null> {
  try {
    const { rows } = await db.query<StoredIssuer>(
      `SELECT ${registryColumns} FROM public.b2b_issuers ORDER BY created_at, issuer_id`,
    );
    return rows;
  } catch (error) {
    if (issuerTableMissing(error)) return null;
    throw error;
  }
}

export class PostgresB2bIssuerRegistry implements B2bIssuerRegistry {
  constructor(
    private readonly db: Pick<Pool, "query">,
    private readonly legacy: B2bIssuerRegistry,
  ) {}

  async getIssuer(issuerId: string): Promise<B2bIssuerRecord | null> {
    let row: StoredIssuer | undefined;
    try {
      const { rows } = await this.db.query<StoredIssuer>(
        `SELECT ${registryColumns} FROM public.b2b_issuers WHERE issuer_id = $1`,
        [issuerId],
      );
      row = rows[0];
    } catch (error) {
      if (!issuerTableMissing(error)) throw error;
    }

    if (!row) return this.legacy.getIssuer(issuerId);
    if (row.status === "PENDING_APPROVAL" || row.status === "REJECTED") return null;

    return {
      issuerId: row.issuer_id,
      label: row.organization_name,
      status: row.status,
      publicKey: row.signing_public_key ?? "",
      apiKeyHash: row.api_key_hash ?? null,
      revokedAt: row.revoked_at?.toISOString() ?? null,
      allowedClusters: row.allowed_clusters ?? [],
      allowedCohortAddresses: row.allowed_cohort_addresses ?? [],
      allowedCourseIds: row.allowed_course_ids ?? [],
      allowedPolicyVersions: row.allowed_policy_versions ?? [],
    };
  }
}

const transitions = {
  APPROVE: { from: "PENDING_APPROVAL", to: "ACTIVE" },
  REJECT: { from: "PENDING_APPROVAL", to: "REJECTED" },
  REVOKE: { from: "ACTIVE", to: "REVOKED" },
} as const;

export type IssuerAdminAction = keyof typeof transitions;

export function parseIssuerAdminAction(input: unknown): { action: IssuerAdminAction; reason: string | null } | null {
  if (!input || typeof input !== "object" || !("action" in input)) return null;
  if (Object.keys(input).some((key) => key !== "action" && key !== "reason")) return null;
  const { action } = input;
  if (action !== "APPROVE" && action !== "REJECT" && action !== "REVOKE") return null;
  const reason = "reason" in input && typeof input.reason === "string" ? input.reason.trim() : "";
  if ("reason" in input && (!reason || reason.length > 500)) return null;
  if (action === "REJECT" && !reason) return null;
  return { action, reason: action === "REJECT" ? reason : null };
}

export async function applyIssuerAdminAction(
  db: Pick<Pool, "query">,
  issuerId: string,
  adminWallet: string,
  { action, reason }: NonNullable<ReturnType<typeof parseIssuerAdminAction>>,
): Promise<"CHANGED" | "NOT_FOUND" | "CONFLICT"> {
  const { from, to } = transitions[action];
  const { rows } = await db.query<{ issuer_id: string }>(`
    UPDATE public.b2b_issuers SET status = $3, updated_at = NOW(),
      approved_by = CASE WHEN $3 = 'ACTIVE' THEN $4 ELSE approved_by END,
      approved_at = CASE WHEN $3 = 'ACTIVE' THEN NOW() ELSE approved_at END,
      rejection_reason = CASE WHEN $3 = 'REJECTED' THEN $5 ELSE rejection_reason END,
      revoked_at = CASE WHEN $3 = 'REVOKED' THEN NOW() ELSE revoked_at END
    WHERE issuer_id = $1 AND status = $2
    RETURNING issuer_id
  `, [issuerId, from, to, adminWallet, reason]);
  if (rows.length) return "CHANGED";
  const current = await db.query("SELECT 1 FROM public.b2b_issuers WHERE issuer_id = $1", [issuerId]);
  return current.rows.length ? "CONFLICT" : "NOT_FOUND";
}
