"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  type CommitmentView,
  ERROR_LABEL,
  OUTCOME_LABEL,
  type ResultAttestation,
  type ResultDetail,
  consoleApi,
  formatTestUsdc,
  formatTime,
  shortKey,
  parseStatusFilter,
} from "../../../../../lib/console-api";
import { useSignInRedirect } from "../../../_components/console-session";
import { CopyKey } from "../../../_components/copy-key";
import { RetryNotice } from "../../../_components/retry-notice";
import { StatusBadge } from "../../../_components/status-badge";

const PENDING_REFRESH_MS = 15_000;

type State =
  | { kind: "loading" }
  | { kind: "ready"; detail: ResultDetail }
  | { kind: "not-found" }
  | { kind: "error"; message: string };

type StepState = "done" | "current" | "failed" | "upcoming";
interface Step {
  title: string;
  state: StepState;
  note: string;
}

const FINAL_OUTCOME_LABEL: Record<NonNullable<CommitmentView["outcome"]>, string> = {
  PASS: "Passed",
  FAIL: "Failed",
  CANCELLED: "Cancelled",
};

function backHref(raw: string | null): string {
  if (!raw) return "/console";
  const status = parseStatusFilter(new URLSearchParams(raw).get("status"));
  return status ? `/console?status=${status}` : "/console";
}

function buildSteps(attestation: ResultAttestation, commitment: CommitmentView | null): Step[] {
  const received: Step = {
    title: "Received",
    state: "done",
    note: `Lock-In accepted your signed result on ${formatTime(attestation.recordedAt)}.`,
  };

  let executed: Step;
  if (attestation.txStatus === "CONFIRMED") {
    executed = {
      title: "Executed on-chain",
      state: "done",
      note: attestation.confirmedAt
        ? `Recorded on Devnet on ${formatTime(attestation.confirmedAt)}.`
        : "Recorded on Devnet.",
    };
  } else if (attestation.txStatus === "FAILED") {
    executed = {
      title: "Executed on-chain",
      state: "failed",
      note: attestation.errorCode ? ERROR_LABEL[attestation.errorCode] : "Execution failed.",
    };
  } else {
    executed = {
      title: "Executed on-chain",
      state: "current",
      note:
        attestation.outcome === "PROVISIONAL_FAIL"
          ? `A fail can only be recorded after the course cutoff (${commitment ? formatTime(commitment.cutoffAt) : "not known yet"}).`
          : "Waiting for the Lock-In worker to send it to Devnet.",
    };
  }

  const state = commitment?.state;
  const finalStep: Step = {
    title: "Final result",
    state: "upcoming",
    note: "Not reached yet.",
  };
  const settledStep: Step = {
    title: "Settled",
    state: "upcoming",
    note: "Not reached yet.",
  };

  if (attestation.txStatus === "FAILED") {
    finalStep.note = "Not reached. This result was not applied.";
    settledStep.note = "The learner's deposit follows the program's timeout rules instead.";
  } else if (state === "PROVISIONAL_FAIL") {
    finalStep.state = "current";
    finalStep.note = "The learner can appeal before the result becomes final.";
  } else if (state === "APPEALED") {
    finalStep.state = "current";
    finalStep.note = "The learner appealed. An appeal reviewer decides next.";
  } else if (state === "FINAL" || state === "SETTLED") {
    finalStep.state = "done";
    finalStep.note = `${commitment?.outcome ? FINAL_OUTCOME_LABEL[commitment.outcome] : "Final"}${
      commitment?.finalizedAt ? ` on ${formatTime(commitment.finalizedAt)}` : ""
    }.`;
    if (state === "SETTLED") {
      settledStep.state = "done";
      settledStep.note = commitment?.settledAt
        ? `Funds moved on ${formatTime(commitment.settledAt)}.`
        : "Funds moved.";
    } else {
      settledStep.state = "current";
      settledStep.note = "Final and waiting for settlement to move the funds.";
    }
  }

  return [received, executed, finalStep, settledStep];
}

function StepMark({ state, index }: { state: StepState; index: number }) {
  if (state === "done") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m5 12 5 5 9-10" />
      </svg>
    );
  }
  if (state === "failed") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M7 7l10 10M17 7 7 17" />
      </svg>
    );
  }
  return <span aria-hidden="true">{index + 1}</span>;
}

const STEP_STATE_TEXT: Record<StepState, string> = {
  done: "Done",
  current: "In progress",
  failed: "Failed",
  upcoming: "Not started",
};

export function ResultDetailView({ decisionId }: { decisionId: string }) {
  const params = useSearchParams();
  const back = backHref(params.get("back"));
  const redirectToSignIn = useSignInRedirect();
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setState({ kind: "loading" });
      const result = await consoleApi.detail(decisionId);
      if (result.kind === "ok") setState({ kind: "ready", detail: result.data });
      else if (result.kind === "unauthenticated") redirectToSignIn();
      else if (result.kind === "not-found") setState({ kind: "not-found" });
      else if (!quiet) setState({ kind: "error", message: result.message });
    },
    [decisionId, redirectToSignIn],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const pending = state.kind === "ready" && state.detail.attestation.txStatus === "PENDING";
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => void load(true), PENDING_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [pending, load]);

  return (
    <section className="workspace-page" aria-labelledby="result-title">
      <div className="stack-lg">
        <nav aria-label="Breadcrumb">
          <ol className="breadcrumb">
            <li>
              <Link href={back}>Results</Link>
            </li>
            <li aria-current="page">
              {state.kind === "ready" ? (
                <span className="mono">{shortKey(state.detail.attestation.learnerWallet)}</span>
              ) : (
                "Result"
              )}
            </li>
          </ol>
        </nav>

        {state.kind === "loading" ? (
          <>
            <h1 id="result-title" className="page-title">
              Result
            </h1>
            <p className="meta" role="status">
              Loading the result and reading its commitment from Devnet…
            </p>
          </>
        ) : null}

        {state.kind === "not-found" ? (
          <div className="stack-sm">
            <h1 id="result-title" className="page-title">
              Result not found
            </h1>
            <p className="prose">
              Your issuer has no result with this decision ID. Check the link, or find the result in
              your list.
            </p>
          </div>
        ) : null}

        {state.kind === "error" ? (
          <>
            <h1 id="result-title" className="page-title">
              Result
            </h1>
            <RetryNotice
              title="This result could not load"
              message={state.message}
              onRetry={load}
            />
          </>
        ) : null}

        {state.kind === "ready" ? <DetailBody detail={state.detail} pending={pending} /> : null}
      </div>
    </section>
  );
}

function DetailBody({ detail, pending }: { detail: ResultDetail; pending: boolean }) {
  const { attestation, commitment } = detail;
  const steps = buildSteps(attestation, commitment);

  return (
    <>
      <div className="stack-sm">
        <div className="btn-row">
          <StatusBadge status={attestation.txStatus} />
          <span className="tag tag-devnet">Devnet</span>
        </div>
        <h1 id="result-title" className="page-title">
          {OUTCOME_LABEL[attestation.outcome]} result
        </h1>
        <p className="meta">
          Decision <span className="mono">{attestation.decisionId}</span>
        </p>
        {pending ? (
          <p className="meta" role="status">
            Pending. This page checks again every 15 seconds.
          </p>
        ) : null}
      </div>

      <div className="detail-layout">
        <div className="detail-main stack-lg">
          <ol className="progress" aria-label="Result progress">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="progress-step"
                data-state={step.state}
                aria-current={step.state === "current" ? "step" : undefined}
              >
                <span className="progress-mark">
                  <StepMark state={step.state} index={index} />
                </span>
                <span className="progress-text">
                  <span className="progress-title">
                    {step.title}
                    <span className="sr-only">: {STEP_STATE_TEXT[step.state]}</span>
                  </span>
                  <span className="meta">{step.note}</span>
                </span>
              </li>
            ))}
          </ol>

          {attestation.txStatus === "FAILED" ? (
            <div className="callout callout-fail" role="note">
              <div className="stack-xs">
                <p className="callout-title">
                  {attestation.errorCode ? ERROR_LABEL[attestation.errorCode] : "Execution failed"}
                </p>
                {attestation.errorMessage ? <p>{attestation.errorMessage}</p> : null}
                {attestation.errorCode ? (
                  <p className="meta">
                    Error code <span className="mono">{attestation.errorCode}</span>
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="stack-lg">
            <section className="stack-md" aria-labelledby="money-title">
              <h2 id="money-title" className="h3">
                Learner deposit
              </h2>
              <MoneyBreakdown commitment={commitment} />
            </section>

            <section className="stack-md" aria-labelledby="reason-title">
              <h2 id="reason-title" className="h3">
                Your reason
              </h2>
              <blockquote className="reason">{attestation.reason}</blockquote>
              <p className="meta">
                Evaluated on{" "}
                <time dateTime={attestation.evaluatedAt}>
                  {formatTime(attestation.evaluatedAt)}
                </time>
              </p>
            </section>
          </div>
        </div>

        <aside className="detail-aside stack-md" aria-labelledby="record-title">
          <h2 id="record-title" className="h3">
            Record
          </h2>
          <dl className="kv">
            <div className="kv-row">
              <dt>Learner wallet</dt>
              <dd>
                <CopyKey value={attestation.learnerWallet} label="learner wallet" />
              </dd>
            </div>
            <div className="kv-row">
              <dt>Course ID</dt>
              <dd>
                <CopyKey value={attestation.courseId} label="course ID" />
              </dd>
            </div>
            <div className="kv-row">
              <dt>Cohort</dt>
              <dd>
                <CopyKey value={attestation.cohortAddress} label="cohort address" />
              </dd>
            </div>
            <div className="kv-row">
              <dt>Commitment</dt>
              <dd>
                {commitment ? (
                  <a href={commitment.explorer.commitment} target="_blank" rel="noreferrer">
                    View on Explorer
                  </a>
                ) : (
                  <CopyKey value={attestation.commitmentAddress} label="commitment address" />
                )}
              </dd>
            </div>
            <div className="kv-row">
              <dt>Decision transaction</dt>
              <dd>
                {commitment?.explorer.decisionTx ? (
                  <a href={commitment.explorer.decisionTx} target="_blank" rel="noreferrer">
                    View on Explorer
                  </a>
                ) : (
                  <span className="meta">Not sent yet</span>
                )}
              </dd>
            </div>
            <div className="kv-row">
              <dt>Recorded</dt>
              <dd>
                <time dateTime={attestation.recordedAt}>{formatTime(attestation.recordedAt)}</time>
              </dd>
            </div>
            <div className="kv-row">
              <dt>Last update</dt>
              <dd>
                <time dateTime={attestation.updatedAt}>{formatTime(attestation.updatedAt)}</time>
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}

function MoneyBreakdown({ commitment }: { commitment: CommitmentView | null }) {
  if (!commitment) {
    return (
      <p className="prose meta">
        No commitment account was found on Devnet at the recorded address, so there is no deposit to
        show.
      </p>
    );
  }
  return (
    <dl className="kv money-list">
      <div className="kv-row">
        <dt>Deposit</dt>
        <dd className="money">{formatTestUsdc(commitment.principal)}</dd>
      </div>
      {commitment.funds ? (
        <>
          <div className="kv-row">
            <dt>Refunded to learner</dt>
            <dd className="money">{formatTestUsdc(commitment.funds.refund)}</dd>
          </div>
          <div className="kv-row">
            <dt>Deducted</dt>
            <dd className="money">{formatTestUsdc(commitment.funds.slash)}</dd>
          </div>
        </>
      ) : (
        <div className="kv-row">
          <dt>Refund and deduction</dt>
          <dd className="meta">Set when the result is final</dd>
        </div>
      )}
      {commitment.fixedReward ? <BonusRow reward={commitment.fixedReward} /> : null}
    </dl>
  );
}

function BonusRow({ reward }: { reward: NonNullable<CommitmentView["fixedReward"]> }) {
  if (reward.status === "RELEASED") {
    return (
      <div className="kv-row">
        <dt>Bonus</dt>
        <dd>
          <span className="money">No bonus</span>
          <span className="meta bonus-note">
            The reserved {formatTestUsdc(reward.amount)} went back to the bonus pool.
          </span>
        </dd>
      </div>
    );
  }
  return (
    <div className="kv-row">
      <dt>{reward.status === "PAID" ? "Bonus paid" : "Bonus reserved"}</dt>
      <dd className="money">{formatTestUsdc(reward.amount)}</dd>
    </div>
  );
}
