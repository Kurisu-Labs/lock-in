"use client";

import { useCallback, useEffect, useState } from "react";
import {
  type AdminIssuerAction,
  type AdminProtocolOverview,
  adminApi,
} from "../../../lib/admin-api";

type IssuerStatus = "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "REVOKED";

const TABS: readonly IssuerStatus[] = ["PENDING_APPROVAL", "ACTIVE", "REJECTED", "REVOKED"];

const STATUS_TAG: Record<IssuerStatus, string> = {
  PENDING_APPROVAL: "tag-warn",
  ACTIVE: "tag-ok",
  REJECTED: "tag-fail",
  REVOKED: "tag-fail",
};

const ACTION_COPY: Record<AdminIssuerAction, { verb: string; line: string }> = {
  APPROVE: { verb: "Approve", line: "They can set up keys and send results right away." },
  REJECT: { verb: "Reject", line: "They see your reason on their Console." },
  REVOKE: { verb: "Revoke", line: "Their Console access and new results are blocked." },
};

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
  const [selection, setSelection] = useState<{
    issuerId: string;
    action: AdminIssuerAction;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<IssuerStatus>("PENDING_APPROVAL");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await adminApi.overview();
    if (result.ok) setSummary(result.data);
    else if (result.status === 401) onSessionEnd();
    else setError(result.message);
    setLoading(false);
  }, [onSessionEnd]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitAction() {
    if (!selection) return;
    setSaving(true);
    setError(null);
    setNotice("");
    const result = await adminApi.issuerAction(
      selection.issuerId,
      selection.action,
      selection.action === "REJECT" ? reason.trim() : undefined,
    );
    if (result.ok) {
      const name =
        summary?.issuers.find((issuer) => issuer.issuerId === selection.issuerId)?.label ??
        selection.issuerId;
      setNotice(`${name} updated.`);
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
    <section className="workspace-page stack-md" aria-labelledby="protocol-admin-title">
      <div className="admin-toolbar">
        <h2 id="protocol-admin-title" className="h2">
          Protocol operations
        </h2>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={load}
          disabled={loading || saving}
        >
          Refresh
        </button>
      </div>
      {error && (
        <p className="callout callout-fail" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {summary?.approvalsAvailable === false && (
        <p className="meta">
          Partner applications are unavailable until the issuer registry migration is applied.
        </p>
      )}
      {loading && (
        <p className="meta" role="status">
          Loading issuer status…
        </p>
      )}
      {summary?.issuers.length === 0 && !loading && (
        <p className="meta">No issuers are registered in this environment.</p>
      )}
      {summary && summary.issuers.length > 0 ? (
        <div className="seg-tabs" role="tablist" aria-label="Issuer status">
          {TABS.map((status) => {
            const count = summary.issuers.filter((issuer) => issuer.status === status).length;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={tab === status}
                className="seg-tab"
                onClick={() => setTab(status)}
              >
                {labels[status]} <span className="mono">{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {summary && summary.issuers.length > 0 ? (
        <ul className="issuer-list" role="tabpanel" aria-label={labels[tab]}>
          {summary.issuers
            .filter((issuer) => issuer.status === tab)
            .map((issuer) => (
              <li key={issuer.issuerId} className="issuer-row">
                <div className="issuer-main">
                  <strong>{issuer.label}</strong>
                  <span className="meta mono">{issuer.issuerId}</span>
                  {issuer.description ? <span className="meta">{issuer.description}</span> : null}
                </div>
                <span className={`tag ${STATUS_TAG[issuer.status]}`}>{labels[issuer.status]}</span>
                <span className="meta">
                  {issuer.courseCount} courses · {issuer.policyCount} policies ·{" "}
                  {issuer.results.confirmed} confirmed, {issuer.results.pending} pending,{" "}
                  {issuer.results.failed} failed
                </span>
                {issuer.managed ? (
                  <div className="btn-row">
                    {issuer.status === "PENDING_APPROVAL"
                      ? (["APPROVE", "REJECT"] as const).map((action) => (
                          <button
                            type="button"
                            key={action}
                            className={`btn btn-small ${action === "APPROVE" ? "btn-primary" : "btn-secondary"}`}
                            disabled={loading || saving}
                            onClick={() => setSelection({ issuerId: issuer.issuerId, action })}
                          >
                            {ACTION_COPY[action].verb}
                          </button>
                        ))
                      : null}
                    {issuer.status === "ACTIVE" ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        disabled={loading || saving}
                        onClick={() =>
                          setSelection({ issuerId: issuer.issuerId, action: "REVOKE" })
                        }
                      >
                        Revoke access
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          {summary.issuers.every((issuer) => issuer.status !== tab) ? (
            <li className="meta">No {labels[tab].toLowerCase()} issuers.</li>
          ) : null}
        </ul>
      ) : null}
      {selection ? (
        <div className="dialog-backdrop">
          <form
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="issuer-action-title"
            onSubmit={(event) => {
              event.preventDefault();
              void submitAction();
            }}
          >
            <h2 id="issuer-action-title" className="h3">
              {ACTION_COPY[selection.action].verb}{" "}
              {summary?.issuers.find((issuer) => issuer.issuerId === selection.issuerId)?.label ??
                selection.issuerId}
              ?
            </h2>
            <p className="meta">{ACTION_COPY[selection.action].line}</p>
            {selection.action === "REJECT" ? (
              <label className="field">
                <span className="field-label">Rejection reason</span>
                <textarea
                  className="input"
                  rows={3}
                  value={reason}
                  required
                  maxLength={500}
                  disabled={saving}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            ) : null}
            <div className="btn-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || (selection.action === "REJECT" && !reason.trim())}
              >
                {saving ? "Saving…" : ACTION_COPY[selection.action].verb}
              </button>
              <button
                type="button"
                className="btn btn-tertiary"
                disabled={saving}
                onClick={() => {
                  setSelection(null);
                  setReason("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}
