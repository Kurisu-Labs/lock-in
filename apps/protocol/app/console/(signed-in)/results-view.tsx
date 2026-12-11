"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ERROR_LABEL,
  OUTCOME_LABEL,
  type ResultList,
  type ResultListItem,
  STATUS_LABEL,
  type TxStatus,
  consoleApi,
  formatShortTime,
  formatTime,
  localTimeZoneName,
  parseStatusFilter,
  shortKey,
} from "../../../lib/console-api";
import { usePartner, useSignInRedirect } from "../_components/console-session";
import { CopyKey } from "../_components/copy-key";
import { RetryNotice } from "../_components/retry-notice";
import { StatusBadge } from "../_components/status-badge";

import { DemoPassForm } from "./demo-pass-form";

const PAGE_SIZE = 50;
const FILTERS: { value: TxStatus | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "PENDING", label: STATUS_LABEL.PENDING },
  { value: "CONFIRMED", label: STATUS_LABEL.CONFIRMED },
  { value: "FAILED", label: STATUS_LABEL.FAILED },
];

const FILTER_TINT: Record<TxStatus | "ALL", string> = {
  ALL: "tint-sky",
  PENDING: "tint-butter",
  CONFIRMED: "tint-mint",
  FAILED: "tint-rose",
};

const EMPTY_FILTER_COPY: Record<TxStatus, string> = {
  PENDING: "Nothing is waiting. Every result you sent has been executed or has failed.",
  CONFIRMED:
    "No result has been executed on-chain yet. Pending results usually confirm within a few minutes.",
  FAILED: "No result has failed.",
};

type State =
  | { kind: "loading" }
  | {
      kind: "ready";
      list: ResultList;
      loadingMore: boolean;
      moreError: string | null;
    }
  | { kind: "error"; message: string };

function filterHref(status: TxStatus | null): string {
  return status ? `/console?status=${status}` : "/console";
}

export function ResultsView() {
  const partner = usePartner();
  const params = useSearchParams();
  const status = parseStatusFilter(params.get("status"));
  const redirectToSignIn = useSignInRedirect();
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await consoleApi.list({ status, limit: PAGE_SIZE });
    if (result.kind === "ok") {
      setState({
        kind: "ready",
        list: result.data,
        loadingMore: false,
        moreError: null,
      });
    } else if (result.kind === "unauthenticated") {
      redirectToSignIn();
    } else {
      setState({
        kind: "error",
        message: result.kind === "error" ? result.message : "Results could not be loaded.",
      });
    }
  }, [status, redirectToSignIn]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (state.kind !== "ready" || !state.list.nextCursor) return;
    const current = state.list;
    setState({ ...state, loadingMore: true, moreError: null });
    const result = await consoleApi.list({
      status,
      cursor: current.nextCursor,
      limit: PAGE_SIZE,
    });
    if (result.kind === "ok") {
      setState({
        kind: "ready",
        list: {
          items: [...current.items, ...result.data.items],
          nextCursor: result.data.nextCursor,
          counts: result.data.counts,
        },
        loadingMore: false,
        moreError: null,
      });
    } else if (result.kind === "unauthenticated") {
      redirectToSignIn();
    } else {
      setState({
        kind: "ready",
        list: current,
        loadingMore: false,
        moreError: "More results could not be loaded. Try again.",
      });
    }
  }

  const counts = state.kind === "ready" ? state.list.counts : null;
  const backQuery = status ? `?back=${encodeURIComponent(`status=${status}`)}` : "";

  return (
    <section className="workspace-page" aria-labelledby="results-title">
      <div className="stack-lg">
        <div className="stack-xs">
          <h1 id="results-title" className="page-title">
            Results
          </h1>
          <p className="meta">Every learner result you sent, newest first.</p>
        </div>

        <DemoPassForm />

        <nav aria-label="Filter by execution status">
          <ul className="stat-filters">
            {FILTERS.map((filter) => {
              const active = filter.value === status;
              const count = counts ? counts[filter.value ?? "all"] : null;
              return (
                <li key={filter.label}>
                  <Link
                    href={filterHref(filter.value)}
                    className={`stat-filter ${FILTER_TINT[filter.value ?? "ALL"]}`}
                    aria-current={active ? "page" : undefined}
                    scroll={false}
                  >
                    <span className="stat-filter-count mono">{count ?? "–"}</span>
                    <span className="stat-filter-label">{filter.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {state.kind === "loading" ? (
          <p className="meta" role="status" aria-live="polite">
            Loading results…
          </p>
        ) : null}

        {state.kind === "error" ? (
          <RetryNotice title="Results could not load" message={state.message} onRetry={load} />
        ) : null}

        {state.kind === "ready" && state.list.items.length === 0 ? (
          status === null ? (
            <div className="empty-state stack-sm">
              <p className="h3">
                {partner.setup && !partner.setup.isComplete
                  ? "Finish setting up your integration"
                  : "No results sent yet"}
              </p>
              <p className="prose meta">
                {partner.setup && !partner.setup.isComplete
                  ? "Add your signing key, API key, and policy. Then results can arrive."
                  : "Results appear here when your platform sends its first signed result."}
              </p>
              <div className="btn-row">
                <Link href="/console/setup" className="btn btn-primary btn-small">
                  Open Setup
                </Link>
                <Link href="/docs#send" className="btn btn-secondary btn-small">
                  Integration guide
                </Link>
              </div>
            </div>
          ) : (
            <div className="empty-state stack-sm">
              <p className="h3">No {STATUS_LABEL[status].toLowerCase()} results</p>
              <p className="prose meta">{EMPTY_FILTER_COPY[status]}</p>
              <p>
                <Link href="/console" scroll={false}>
                  Show all results
                </Link>
              </p>
            </div>
          )
        ) : null}

        {state.kind === "ready" && state.list.items.length > 0 ? (
          <>
            <div className="results-wrap">
              <table className="results">
                <caption className="sr-only">
                  {status ? `${STATUS_LABEL[status]} results` : "All results"}, newest first
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Learner wallet</th>
                    <th scope="col">Course</th>
                    <th scope="col">Outcome</th>
                    <th scope="col">Execution</th>
                    <th scope="col">Recorded</th>
                    <th scope="col">Last update</th>
                    <th scope="col">
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {state.list.items.map((item) => (
                    <ResultRow key={item.decisionId} item={item} backQuery={backQuery} />
                  ))}
                </tbody>
              </table>
            </div>
            <p className="meta">Times are in your time zone ({localTimeZoneName()}).</p>
            <div className="btn-row">
              {state.list.nextCursor ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={loadMore}
                  disabled={state.loadingMore}
                >
                  {state.loadingMore ? "Loading…" : "Show more results"}
                </button>
              ) : (
                <p className="meta">
                  Showing all {state.list.items.length}{" "}
                  {state.list.items.length === 1 ? "result" : "results"}.
                </p>
              )}
              {state.moreError ? (
                <p className="meta" role="alert">
                  {state.moreError}
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

function ResultRow({ item, backQuery }: { item: ResultListItem; backQuery: string }) {
  return (
    <tr>
      <td data-label="Learner wallet">
        <CopyKey value={item.learnerWallet} label="learner wallet" />
      </td>
      <td data-label="Course">
        <span className="mono" title={item.courseId}>
          {shortKey(item.courseId)}
        </span>
      </td>
      <td data-label="Outcome">{OUTCOME_LABEL[item.outcome]}</td>
      <td data-label="Execution">
        <div className="exec-cell">
          <StatusBadge status={item.txStatus} />
          {item.errorCode ? <span className="meta">{ERROR_LABEL[item.errorCode]}</span> : null}
        </div>
      </td>
      <td data-label="Recorded">
        <time dateTime={item.recordedAt} title={formatTime(item.recordedAt)}>
          {formatShortTime(item.recordedAt)}
        </time>
      </td>
      <td data-label="Last update">
        <time dateTime={item.updatedAt} title={formatTime(item.updatedAt)}>
          {formatShortTime(item.updatedAt)}
        </time>
      </td>
      <td className="row-action">
        <Link
          href={`/console/results/${item.decisionId}${backQuery}`}
          className="btn btn-secondary btn-small"
          aria-label={`Open the ${OUTCOME_LABEL[item.outcome].toLowerCase()} result for ${shortKey(item.learnerWallet)}`}
        >
          Open
        </Link>
      </td>
    </tr>
  );
}
