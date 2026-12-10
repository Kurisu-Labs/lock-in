"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  type AdminReviewAction,
  type AdminReviewItem,
  type AdminReviewQueue,
  adminApi,
} from "../../../lib/admin-api";

const actionLabels: Record<AdminReviewAction, string> = {
  UNLOCK_RETAKE: "Unlock retake",
  PASS: "Record pass",
  PROVISIONAL_FAIL: "Record provisional fail",
};

const utcTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
});

function ReviewCard({ item, opened, busy, onOpen, onAction }: {
  item: AdminReviewItem;
  opened: boolean;
  busy: boolean;
  onOpen: () => void;
  onAction: (action: AdminReviewAction, reason: string) => Promise<void>;
}) {
  const [choice, setChoice] = useState<AdminReviewAction | "">("");
  const [reason, setReason] = useState("");
  const action = choice && item.actions.includes(choice) ? choice : item.actions[0];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || !reason.trim()) return;
    await onAction(action, reason.trim());
  }

  return (
    <article className="admin-record stack-md">
      <div className="admin-toolbar">
        <h3 className="mono admin-wallet" title={item.wallet}>{item.wallet.slice(0, 8)}…{item.wallet.slice(-6)}</h3>
        <span className="meta">{item.state.toLowerCase().replaceAll("_", " ")}</span>
      </div>
      <p>{item.reason}</p>
      {item.artifactUrl && /^https:\/\//i.test(item.artifactUrl) && (
        <a href={item.artifactUrl} target="_blank" rel="noopener noreferrer">Open submitted artifact</a>
      )}
      <dl className="admin-metadata">
        <div><dt>Quiz score</dt><dd>{item.score === null ? "No score" : `${item.score} / ${item.total}`}</dd></div>
        <div><dt>Submit cutoff</dt><dd><time dateTime={item.cutoffAt}>{utcTime.format(new Date(item.cutoffAt))}</time></dd></div>
        <div><dt>Review due</dt><dd><time dateTime={item.reviewDueAt}>{utcTime.format(new Date(item.reviewDueAt))}</time></dd></div>
      </dl>
      {item.actionStatus && (
        <p className="meta" role="status">
          {item.actionStatus === "QUEUED" ? "Decision queued. Refresh to check for confirmation."
            : item.actionStatus === "FAILED" ? "Decision could not be confirmed. Check the operator logs before taking further action."
            : "Decision confirmed."}
        </p>
      )}
      {item.actions.length > 0 && (
        <div className="stack-sm">
          <button type="button" className="btn btn-secondary" onClick={onOpen} disabled={busy} aria-expanded={opened}>
            {opened ? "Close review" : "Review"}
          </button>
          {opened && (
            <form className="stack-sm" onSubmit={submit}>
              <label className="field">
                <span className="field-label">Action</span>
                <select className="input" disabled={busy} value={action ?? ""} onChange={e => {
                  const value = e.target.value;
                  if (value === "PASS" || value === "UNLOCK_RETAKE" || value === "PROVISIONAL_FAIL") setChoice(value);
                }}>
                  {item.actions.map((option) => <option key={option} value={option}>{actionLabels[option]}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Review reason</span>
                <textarea className="input" rows={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} required disabled={busy} />
              </label>
              {action === "PROVISIONAL_FAIL" && <p className="meta">The learner can appeal this decision before it becomes final.</p>}
              <div className="btn-row">
                <button type="submit" className="btn btn-primary" disabled={busy || !reason.trim()}>
                  {busy ? "Saving…" : action ? actionLabels[action] : "Save review"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

export function LearnReviews({ onSessionEnd }: { onSessionEnd: () => void }) {
  const [queue, setQueue] = useState<AdminReviewQueue | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (cursor?: string) => {
    setLoading(true);
    setError(null);
    const response = await adminApi.reviews(cursor);
    if (response.ok) {
      setQueue((current) => cursor && current
        ? { ...response.data, items: [...current.items, ...response.data.items] }
        : response.data);
    } else if (response.status === 401) onSessionEnd();
    else setError(response.message);
    setLoading(false);
  }, [onSessionEnd]);

  useEffect(() => { void load(); }, [load]);

  async function submit(item: AdminReviewItem, action: AdminReviewAction, reason: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await adminApi.review(
      item.wallet, action, reason, action === "PASS" ? item.submissionId ?? undefined : undefined,
    );
    if (result.ok) {
      setOpened(null);
      setNotice(result.data.status === "APPLIED" ? "Retake opened." : "Decision queued for the verifier worker.");
      await load();
    } else if (result.status === 401) onSessionEnd();
    else setError(result.message);
    setBusy(false);
  }

  return (
    <section className="panel stack-md" aria-labelledby="learn-admin-title">
      <div className="admin-toolbar">
        <h2 id="learn-admin-title" className="h2">Learn review queue</h2>
        <button type="button" className="btn btn-secondary" onClick={() => load()} disabled={loading || busy}>Refresh</button>
      </div>
      {error && <p className="callout callout-fail" role="alert">{error}</p>}
      {notice && <p className="callout callout-info" role="status">{notice}</p>}
      {loading && <p className="meta" role="status">Loading the review queue…</p>}
      {queue && queue.items.length === 0 && !loading && (
        <p className="meta">No reviews in this batch. {queue.nextCursor && "Load more to continue."}</p>
      )}
      {queue?.items.map(item=>(
        <ReviewCard key={item.commitmentAddress} item={item} opened={opened===item.wallet} busy={busy || loading}
          onOpen={()=>setOpened(opened===item.wallet ? null : item.wallet)}
          onAction={(action,reason)=>submit(item,action,reason)} />
      ))}
      {queue?.nextCursor && (
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" onClick={()=>load(queue.nextCursor ?? undefined)} disabled={loading || busy}>Load more</button>
        </div>
      )}
    </section>
  );
}
