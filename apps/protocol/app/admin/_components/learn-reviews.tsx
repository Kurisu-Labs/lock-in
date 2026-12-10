"use client";

import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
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
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZoneName: "short",
});

function shortWallet(wallet: string): string {
  return `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
}

function urgency(dueAt: string): { label: string; tag: string } {
  const hours = (new Date(dueAt).getTime() - Date.now()) / 3_600_000;
  if (hours < 0) return { label: "Overdue", tag: "tag-fail" };
  if (hours < 24) return { label: "Due today", tag: "tag-warn" };
  return { label: `${Math.ceil(hours / 24)} days left`, tag: "tag-info" };
}

function ReviewDrawer({
  item,
  busy,
  onClose,
  onAction,
}: {
  item: AdminReviewItem;
  busy: boolean;
  onClose: () => void;
  onAction: (action: AdminReviewAction, reason: string) => Promise<void>;
}) {
  const [choice, setChoice] = useState<AdminReviewAction | null>(item.actions[0] ?? null);
  const [reason, setReason] = useState("");
  const titleId = useId();

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice || !reason.trim()) return;
    await onAction(choice, reason.trim());
  }

  return (
    <div className="drawer-backdrop">
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="admin-toolbar">
          <h2 id={titleId} className="h3 mono" title={item.wallet}>
            {shortWallet(item.wallet)}
          </h2>
          <button
            type="button"
            className="btn btn-tertiary btn-small"
            onClick={onClose}
            disabled={busy}
          >
            Close
          </button>
        </div>
        <p>{item.reason}</p>
        {item.artifactUrl && /^https:\/\//i.test(item.artifactUrl) ? (
          <a href={item.artifactUrl} target="_blank" rel="noopener noreferrer">
            Open submitted artifact
          </a>
        ) : null}
        <dl className="kv">
          <div className="kv-row">
            <dt>Quiz score</dt>
            <dd>{item.score === null ? "No score" : `${item.score} / ${item.total}`}</dd>
          </div>
          <div className="kv-row">
            <dt>Submit cutoff</dt>
            <dd>
              <time dateTime={item.cutoffAt}>{utcTime.format(new Date(item.cutoffAt))}</time>
            </dd>
          </div>
          <div className="kv-row">
            <dt>Review due</dt>
            <dd>
              <time dateTime={item.reviewDueAt}>{utcTime.format(new Date(item.reviewDueAt))}</time>
            </dd>
          </div>
        </dl>
        {item.actions.length > 0 ? (
          <form className="stack-md" onSubmit={submit}>
            <fieldset className="field-group">
              <legend className="field-legend">Decision</legend>
              {item.actions.map((option) => (
                <label key={option} className="check-row">
                  <input
                    type="radio"
                    name="decision"
                    value={option}
                    checked={choice === option}
                    onChange={() => setChoice(option)}
                    disabled={busy}
                  />
                  {actionLabels[option]}
                </label>
              ))}
            </fieldset>
            <label className="field">
              <span className="field-label">Reason</span>
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                disabled={busy}
              />
            </label>
            {choice === "PROVISIONAL_FAIL" ? (
              <p className="meta">The learner can appeal before this becomes final.</p>
            ) : null}
            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={busy || !choice || !reason.trim()}
            >
              {busy
                ? "Saving…"
                : choice
                  ? `${actionLabels[choice]} for ${shortWallet(item.wallet)}`
                  : "Choose a decision"}
            </button>
          </form>
        ) : (
          <p className="meta">No action is available for this commitment.</p>
        )}
      </aside>
    </div>
  );
}

export function LearnReviews({ onSessionEnd }: { onSessionEnd: () => void }) {
  const [queue, setQueue] = useState<AdminReviewQueue | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      const response = await adminApi.reviews(cursor);
      if (response.ok) {
        setQueue((current) =>
          cursor && current
            ? {
                ...response.data,
                items: [...current.items, ...response.data.items],
              }
            : response.data,
        );
      } else if (response.status === 401) onSessionEnd();
      else setError(response.message);
      setLoading(false);
    },
    [onSessionEnd],
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(item: AdminReviewItem, action: AdminReviewAction, reason: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await adminApi.review(
      item.wallet,
      action,
      reason,
      action === "PASS" ? (item.submissionId ?? undefined) : undefined,
    );
    if (result.ok) {
      setOpened(null);
      setNotice(
        result.data.status === "APPLIED"
          ? "Retake opened."
          : "Decision queued for the verifier worker.",
      );
      await load();
    } else if (result.status === 401) onSessionEnd();
    else setError(result.message);
    setBusy(false);
  }

  const openedItem = queue?.items.find((item) => item.wallet === opened) ?? null;

  return (
    <section className="workspace-page stack-md" aria-labelledby="learn-admin-title">
      <div className="admin-toolbar">
        <h2 id="learn-admin-title" className="h2">
          Learn review queue
        </h2>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => load()}
          disabled={loading || busy}
        >
          Refresh
        </button>
      </div>
      {error && (
        <p className="callout callout-fail" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="callout callout-info" role="status">
          {notice}
        </p>
      )}
      {loading && (
        <p className="meta" role="status">
          Loading the review queue…
        </p>
      )}
      {queue && queue.items.length === 0 && !loading && (
        <p className="meta">
          No reviews in this batch. {queue.nextCursor && "Load more to continue."}
        </p>
      )}
      {queue && queue.items.length > 0 ? (
        <div className="results-wrap">
          <table className="results">
            <caption className="sr-only">Learn reviews, soonest due first</caption>
            <thead>
              <tr>
                <th scope="col">Learner wallet</th>
                <th scope="col">State</th>
                <th scope="col">Quiz</th>
                <th scope="col">Review due</th>
                <th scope="col">
                  <span className="sr-only">Review</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...queue.items]
                .sort((x, y) => x.reviewDueAt.localeCompare(y.reviewDueAt))
                .map((item) => {
                  const due = urgency(item.reviewDueAt);
                  return (
                    <tr key={item.commitmentAddress}>
                      <td data-label="Learner wallet" className="mono" title={item.wallet}>
                        {shortWallet(item.wallet)}
                      </td>
                      <td data-label="State">
                        {item.state.toLowerCase().replaceAll("_", " ")}
                        {item.actionStatus ? (
                          <span className="meta">
                            {" "}
                            ·{" "}
                            {item.actionStatus === "QUEUED"
                              ? "queued"
                              : item.actionStatus === "FAILED"
                                ? "not confirmed, check logs"
                                : "confirmed"}
                          </span>
                        ) : null}
                      </td>
                      <td data-label="Quiz">
                        {item.score === null ? "No score" : `${item.score} / ${item.total}`}
                      </td>
                      <td data-label="Review due">
                        <span className={`tag ${due.tag}`}>{due.label}</span>
                      </td>
                      <td className="row-action">
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          onClick={() => setOpened(item.wallet)}
                          disabled={busy || loading}
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      ) : null}
      {openedItem ? (
        <ReviewDrawer
          key={openedItem.commitmentAddress}
          item={openedItem}
          busy={busy}
          onClose={() => setOpened(null)}
          onAction={(action, reason) => submit(openedItem, action, reason)}
        />
      ) : null}
      {queue?.nextCursor && (
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => load(queue.nextCursor ?? undefined)}
            disabled={loading || busy}
          >
            Load more
          </button>
        </div>
      )}
    </section>
  );
}
