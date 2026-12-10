import { type NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "../../../../../lib/server/admin-auth";
import { listStoredIssuers } from "../../../../../lib/server/b2b-issuer-store";
import { parseB2bIssuerRegistryFromEnv } from "../../../../../lib/server/b2b-verifier";
import { getDbPool } from "../../../../../lib/server/db";
import { apiError, apiJson } from "../../../../../lib/server/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request, "protocol");
  if (admin instanceof NextResponse) return admin;

  try {
    const pool = getDbPool();
    const storedIssuers = await listStoredIssuers(pool);
    const legacy = parseB2bIssuerRegistryFromEnv(process.env.LOCKIN_B2B_ISSUER_REGISTRY_JSON);
    const issuers = new Map<string, {
      issuerId: string;
      label: string;
      status: "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "REVOKED";
      description: string | null;
      managed: boolean;
      courseCount: number;
      policyCount: number;
    }>();
    for (const issuer of legacy.listIssuers()) {
      issuers.set(issuer.issuerId, {
        issuerId: issuer.issuerId, label: issuer.label, status: issuer.status,
        description: null, managed: false,
        courseCount: issuer.allowedCourseIds.length,
        policyCount: issuer.allowedCohortAddresses.length,
      });
    }
    for (const issuer of storedIssuers ?? []) {
      issuers.set(issuer.issuer_id, {
        issuerId: issuer.issuer_id, label: issuer.organization_name, status: issuer.status,
        description: issuer.description, managed: true,
        courseCount: issuer.allowed_course_ids?.length ?? 0,
        policyCount: issuer.allowed_cohort_addresses?.length ?? 0,
      });
    }
    const ordered = [...issuers.values()].sort((a, b) => {
      return Number(b.status === "PENDING_APPROVAL") - Number(a.status === "PENDING_APPROVAL")
        || a.issuerId.localeCompare(b.issuerId);
    });
    const counts = new Map(ordered.map((issuer) => [
      issuer.issuerId,
      { pending: 0, confirmed: 0, failed: 0 },
    ]));
    if (ordered.length) {
      const { rows } = await pool.query<{
        issuer_id: string;
        tx_status: "PENDING" | "CONFIRMED" | "FAILED";
        count: number;
      }>(`
        SELECT a.issuer_id, rd.tx_status, COUNT(*)::int AS count
        FROM b2b_attestations a
        JOIN review_decisions rd ON rd.id = a.review_decision_id
        WHERE a.issuer_id = ANY($1::text[])
        GROUP BY a.issuer_id, rd.tx_status
      `, [ordered.map(({ issuerId }) => issuerId)]);
      for (const row of rows) {
        const summary = counts.get(row.issuer_id);
        if (!summary) continue;
        if (row.tx_status === "PENDING") summary.pending = row.count;
        if (row.tx_status === "CONFIRMED") summary.confirmed = row.count;
        if (row.tx_status === "FAILED") summary.failed = row.count;
      }
    }
    return apiJson({
      approvalsAvailable: storedIssuers !== null,
      issuers: ordered.map((issuer) => ({ ...issuer, results: counts.get(issuer.issuerId) })),
    });
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "Protocol operations are temporarily unavailable.");
  }
}
