"use client";

import { useCallback, useEffect, useState } from "react";
import { type AdminIssuerAction, type AdminProtocolOverview, adminApi } from "../../../lib/admin-api";

const labels = {
  PENDING_APPROVAL: "Pending approval",
  ACTIVE: "Active",
  REJECTED: "Rejected",
  REVOKED: "Revoked",
} as const;

export function ProtocolOverview({ onSessionEnd }: { onSessionEnd: () => void }) {
  const [summary, setSummary] = useState<AdminProtocolOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selection, setSelection] = useState<{ issuerId: string; action: AdminIssuerAction } | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await adminApi.overview();
    if (result.ok) setSummary(result.data);
    else if (result.status === 401) onSessionEnd();
    else setError(result.message);
    setLoading(false);
  }, [onSessionEnd]);

  useEffect(() => { void load(); }, [load]);

  async function submitAction() {
    if (!selection) return;
    setSaving(true);
    setError(null);
    setNotice("");
    const result = await adminApi.issuerAction(
      selection.issuerId, selection.action, selection.action === "REJECT" ? reason.trim() : undefined,
    );
    if (result.ok) {
      setNotice(`Issuer ${selection.issuerId} updated.`);
      setSelection(null);
      setReason("");
      await load();
    } else if (result.status === 401) {
      onSessionEnd();
    } else {
      setError(result.message);
    }
    setSaving(false);
  }

  return (
    <section className="panel stack-md" aria-labelledby="protocol-admin-title">
      <div className="admin-toolbar">
        <h2 id="protocol-admin-title" className="h2">Protocol operations</h2>
        <button type="button" className="btn btn-secondary" onClick={load} disabled={loading || saving}>Refresh</button>
      </div>
      {error && <p className="callout callout-fail" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {summary?.approvalsAvailable === false && <p className="meta">Partner applications are unavailable until the issuer registry migration is applied.</p>}
      {loading && <p className="meta" role="status">Loading issuer status…</p>}
      {summary?.issuers.length === 0 && !loading && <p className="meta">No issuers are registered in this environment.</p>}
      {summary?.issuers.map((issuer) => (
        <article className="admin-record stack-md" key={issuer.issuerId}>
          <div className="admin-toolbar">
            <div>
              <h3>{issuer.label}</h3>
              <p className="meta mono">{issuer.issuerId}</p>
            </div>
            <p className="meta">{labels[issuer.status]}</p>
          </div>
          {issuer.description && <p>{issuer.description}</p>}
          <p className="meta">Courses: {issuer.courseCount} · Policies: {issuer.policyCount}</p>
          <dl className="admin-metadata">
            <div><dt>Pending</dt><dd>{issuer.results.pending}</dd></div>
            <div><dt>Confirmed</dt><dd>{issuer.results.confirmed}</dd></div>
            <div><dt>Failed</dt><dd>{issuer.results.failed}</dd></div>
          </dl>
          {issuer.managed && !selection && (
            <div className="admin-toolbar">
              {issuer.status === "PENDING_APPROVAL" && (["APPROVE", "REJECT"] as const).map((action) => (
                <button type="button" className="btn btn-secondary" key={action} disabled={loading || saving}
                  onClick={() => setSelection({ issuerId: issuer.issuerId, action })}>
                  {action === "APPROVE" ? "Approve" : "Reject"}
                </button>
              ))}
              {issuer.status === "ACTIVE" && (
                <button type="button" className="btn btn-secondary" disabled={loading || saving}
                  onClick={() => setSelection({ issuerId: issuer.issuerId, action: "REVOKE" })}>
                  Revoke access
                </button>
              )}
            </div>
          )}
          {selection?.issuerId === issuer.issuerId && (
            <form className="stack-md" onSubmit={(event) => { event.preventDefault(); void submitAction(); }}>
              {selection.action === "REJECT" && (
                <label className="field">
                  <span className="field-label">Rejection reason</span>
                  <textarea className="input" rows={3} value={reason} required maxLength={500} disabled={saving}
                    onChange={(event) => setReason(event.target.value)} />
                </label>
              )}
              {selection.action === "REVOKE" && <p>Revoking this issuer blocks its Console access and new attestations.</p>}
              <div className="admin-toolbar">
                <button type="submit" className="btn btn-primary" disabled={saving || (selection.action === "REJECT" && !reason.trim())}>
                  {saving ? "Saving…" : `Confirm ${selection.action.toLowerCase()}`}
                </button>
                <button type="button" className="btn btn-secondary" disabled={saving}
                  onClick={() => { setSelection(null); setReason(""); }}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}
