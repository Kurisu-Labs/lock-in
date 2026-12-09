"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiGetChallengeEligibility } from "../../../lib/client/api";
import { LEARNING_PATH_URL } from "../../../lib/learning-path";
import {
  CHALLENGE_PUBLIC_SUMMARY,
  CHALLENGE_SLUG,
  type ChallengeAccessState,
  type ChallengeContentResponse,
  deriveChallengeAccessFromScenario,
  loadChallengeContent,
  mapChallengeEligibilityApiResponse,
} from "../../../lib/reputation-challenge";
import { TopNavBar } from "../../_components/app-shell";
import {
  AlertIcon,
  CheckCircleIcon,
  LockIcon,
  RefreshIcon,
  UnlockIcon,
} from "../../_components/icons";
import { useMockApp } from "../../_components/mock-provider";

type ChallengeLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; payload: ChallengeContentResponse }
  | { status: "denied"; code: 401 | 403 | 404 | 503; message: string };

export function ChallengeWorkspace() {
  const { mode, scenario, sessionRevision, isBusy, openModal, simulateRetrySync } = useMockApp();
  const [liveAccess, setLiveAccess] = useState<ChallengeAccessState | null>(null);
  const [liveLoading, setLiveLoading] = useState(mode === "live");
  const [contentState, setContentState] = useState<ChallengeLoadState>({ status: "idle" });
  const [completedTasks, setCompletedTasks] = useState<string[]>([]);

  const activeWallet = scenario.data?.wallet ?? null;
  const previousWalletRef = useRef<string | null>(activeWallet);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (previousWalletRef.current !== activeWallet) {
      previousWalletRef.current = activeWallet;
      setCompletedTasks([]);
    }
  }, [activeWallet]);

  const loadLiveChallenge = useCallback(() => {
    if (mode !== "live") return;
    const requestId = ++requestIdRef.current;
    setLiveLoading(true);
    setContentState({ status: "loading" });

    void apiGetChallengeEligibility().then(async (eligRes) => {
      if (requestId !== requestIdRef.current) return;
      const mappedAccess = mapChallengeEligibilityApiResponse(eligRes);
      setLiveAccess(mappedAccess);
      setLiveLoading(false);

      if (mappedAccess.kind !== "ready" || !mappedAccess.eligibility.eligible) {
        setContentState({ status: "idle" });
        return;
      }

      const contentRes = await loadChallengeContent("live", CHALLENGE_SLUG, mappedAccess);
      if (requestId !== requestIdRef.current) return;
      if (contentRes.ok) {
        setContentState({ status: "loaded", payload: contentRes.payload });
      } else {
        setContentState({
          status: "denied",
          code: contentRes.status,
          message: contentRes.message,
        });
      }
    });
  }, [mode]);

  useEffect(() => {
    if (mode !== "live") return;
    if (sessionRevision >= 0) {
      loadLiveChallenge();
    }
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadLiveChallenge, mode, sessionRevision]);

  const access: ChallengeAccessState = useMemo(
    () =>
      mode === "live"
        ? (liveAccess ?? {
            kind: "unauthenticated",
            status: 401,
            message: "Sign in with your wallet.",
          })
        : deriveChallengeAccessFromScenario(scenario),
    [liveAccess, mode, scenario],
  );

  // Mock-mode dynamic loader gated behind verified mock eligibility.
  useEffect(() => {
    if (mode === "live") return;
    let cancelled = false;

    if (access.kind !== "ready" || !access.eligibility.eligible) {
      setContentState({ status: "idle" });
      return () => {
        cancelled = true;
      };
    }

    setContentState({ status: "loading" });
    void loadChallengeContent("mock", CHALLENGE_SLUG, access).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setContentState({ status: "loaded", payload: res.payload });
      } else {
        setContentState({ status: "denied", code: res.status, message: res.message });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [access, mode]);

  const isLoading = mode === "live" && liveLoading;

  const effectiveGate:
    | "loading"
    | "unauthenticated"
    | "unavailable"
    | "locked"
    | "unlocked" = isLoading
    ? "loading"
    : access.kind === "unauthenticated" ||
        (contentState.status === "denied" && contentState.code === 401)
      ? "unauthenticated"
      : access.kind === "unavailable" ||
          (contentState.status === "denied" && contentState.code === 503)
        ? "unavailable"
        : access.kind !== "ready" ||
            !access.eligibility.eligible ||
            (contentState.status === "denied" &&
              (contentState.code === 403 || contentState.code === 404))
          ? "locked"
          : "unlocked";

  const statusMessage =
    contentState.status === "denied"
      ? contentState.message
      : access.kind === "ready"
        ? access.eligibility.requirementMessage
        : access.message;

  const handleRetry = () => {
    if (mode === "live") {
      loadLiveChallenge();
    } else {
      simulateRetrySync();
    }
  };

  const toggleTask = (taskId: string) => {
    setCompletedTasks((prev) =>
      prev.includes(taskId) ? prev.filter((item) => item !== taskId) : [...prev, taskId],
    );
  };

  const tasks = contentState.status === "loaded" ? contentState.payload.tasks : [];
  const totalTasks = tasks.length > 0 ? tasks.length : CHALLENGE_PUBLIC_SUMMARY.taskCount;
  const completedCount = completedTasks.filter((id) =>
    tasks.length === 0 ? true : tasks.some((task) => task.id === id),
  ).length;
  const progressPercent = Math.round((completedCount / totalTasks) * 100);

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-md"
        aria-labelledby="challenge-detail-heading"
      >
        <TopNavBar variant="hero" />

        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/challenges" className="breadcrumb-link">
            Internal Challenges
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{CHALLENGE_PUBLIC_SUMMARY.title}</span>
        </nav>

        <div className="stack-sm">
          <div className="path-step-header">
            <span className="path-step-pill">Internal Challenge</span>
            {effectiveGate === "unauthenticated" && (
              <span className="status-badge status-badge-neutral">
                <LockIcon width={14} height={14} />
                <span>Sign in required</span>
              </span>
            )}
            {effectiveGate === "unavailable" && (
              <span className="status-badge status-badge-danger">
                <AlertIcon width={14} height={14} />
                <span>503 · Check unavailable</span>
              </span>
            )}
            {effectiveGate === "locked" && (
              <span className="status-badge status-badge-neutral">
                <LockIcon width={14} height={14} />
                <span>Locked</span>
              </span>
            )}
            {effectiveGate === "unlocked" && (
              <span className="status-badge status-badge-success">
                <UnlockIcon width={14} height={14} />
                <span>Qualified</span>
              </span>
            )}
          </div>

          <h1 id="challenge-detail-heading" className="display-md">
            {CHALLENGE_PUBLIC_SUMMARY.title}
          </h1>
          <p className="prose">{CHALLENGE_PUBLIC_SUMMARY.description}</p>
        </div>

        <p className="hero-meta-text" style={{ margin: 0 }}>
          {CHALLENGE_PUBLIC_SUMMARY.taskCount} audit tasks · {CHALLENGE_PUBLIC_SUMMARY.durationLabel}{" "}
          · Requirement: {CHALLENGE_PUBLIC_SUMMARY.requiredDistinctCourses} distinct verified course
          PASSes
        </p>

        {effectiveGate === "unlocked" && contentState.status === "loaded" && (
          <div className="stack-sm">
            <div className="path-progress-meta">
              <span className="hero-meta-text">
                Audit checklist: {completedCount} of {totalTasks} tasks checked
              </span>
              <span className="mono hero-meta-text">{progressPercent}%</span>
            </div>
            <div className="progress-row">
              <div
                className="progress-track"
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Challenge audit progress"
              >
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <span className="progress-cap">
                {completedCount === totalTasks ? (
                  <CheckCircleIcon width={15} height={15} />
                ) : (
                  <UnlockIcon width={15} height={15} />
                )}
              </span>
            </div>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="challenge-overview-heading">
        <div className="split-8-4">
          <div className="stack-md">
            <div className="stack-sm">
              <span className="section-kicker">Public challenge overview</span>
              <h2 id="challenge-overview-heading" className="section-h2">
                Audit scope
              </h2>
              <p className="prose">
                Restricted audit briefs and deliverables are served only after the server verifies
                two distinct course PASS records on your active wallet.
              </p>
            </div>

            <ol className="lab-outline-list">
              {CHALLENGE_PUBLIC_SUMMARY.publicOutline.map((item) => (
                <li key={item.number} className="lab-outline-row">
                  <span className="mono meta-text">{item.number}</span>
                  <span className="lab-outline-title">{item.title}</span>
                  <span className="meta-text">{item.duration}</span>
                </li>
              ))}
            </ol>
          </div>

          <aside className="deposit-slip" aria-label="Qualification rule">
            <div className="stack-sm" style={{ gap: 4 }}>
              <span className="section-kicker">Reputation rule</span>
              <h2 className="panel-h3">Qualification criteria</h2>
            </div>

            <dl className="kv-list">
              <div className="kv-row">
                <dt>Threshold</dt>
                <dd className="mono">2 distinct courses</dd>
              </div>
              <div className="kv-row">
                <dt>Deduplication</dt>
                <dd>1 count per course ID</dd>
              </div>
              <div className="kv-row">
                <dt>Direct route check</dt>
                <dd>Server enforced (403)</dd>
              </div>
            </dl>

            <Link href="/challenges" className="btn btn-secondary" style={{ width: "100%" }}>
              Check eligibility details
            </Link>
          </aside>
        </div>
      </section>

      {effectiveGate === "loading" && (
        <section className="panel stack-md" aria-labelledby="challenge-gate-loading">
          <h2 id="challenge-gate-loading" className="panel-h3">
            Verifying your distinct course completions...
          </h2>
          <div
            className="stack-md"
            role="status"
            aria-busy="true"
            aria-label="Verifying challenge access"
          >
            <div className="skeleton-line" style={{ width: "42%" }} />
            <div className="skeleton-line" style={{ width: "86%" }} />
          </div>
        </section>
      )}

      {effectiveGate === "unauthenticated" && (
        <section className="panel stack-md" aria-labelledby="challenge-gate-signin">
          <div className="stack-sm">
            <span className="status-badge status-badge-neutral">
              <LockIcon width={14} height={14} />
              <span>401 · Restricted challenge tasks</span>
            </span>
            <h2 id="challenge-gate-signin" className="section-h2">
              Sign in to verify challenge access
            </h2>
            <p className="prose">{statusMessage}</p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openModal("connect")}
            >
              Sign in with wallet
            </button>
            <Link href="/challenges" className="btn btn-secondary">
              Back to challenges
            </Link>
          </div>
        </section>
      )}

      {effectiveGate === "unavailable" && (
        <section className="panel stack-md" aria-labelledby="challenge-gate-error">
          <div className="callout-danger stack-sm" role="alert">
            <div className="feedback-inline-danger">
              <AlertIcon width={18} height={18} />
              <span>503 · Eligibility verification unavailable</span>
            </div>
            <h2 id="challenge-gate-error" className="panel-h3">
              Cannot verify your completion history right now
            </h2>
            <p className="prose" style={{ margin: 0 }}>
              {statusMessage} Restricted audit tasks stay hidden until verification succeeds.
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRetry}
              disabled={isBusy}
            >
              <RefreshIcon width={16} height={16} />
              <span>Retry verification</span>
            </button>
            <Link href="/challenges" className="btn btn-secondary">
              Back to challenges
            </Link>
          </div>
        </section>
      )}

      {effectiveGate === "locked" && (
        <section className="panel stack-md" aria-labelledby="challenge-gate-locked">
          <div className="stack-sm">
            <span className="status-badge status-badge-neutral">
              <LockIcon width={14} height={14} />
              <span>403 · Challenge locked</span>
            </span>
            <h2 id="challenge-gate-locked" className="section-h2">
              Pass 2 distinct approved courses first
            </h2>
            <p className="prose">{statusMessage}</p>
          </div>
          <div className="action-row">
            <Link href={LEARNING_PATH_URL} className="btn btn-primary">
              Go to learning path
            </Link>
            <button type="button" className="btn btn-secondary" onClick={handleRetry}>
              <RefreshIcon width={16} height={16} />
              <span>Refresh status</span>
            </button>
          </div>
        </section>
      )}

      {effectiveGate === "unlocked" && (
        <section className="panel stack-lg" aria-labelledby="challenge-tasks-heading">
          <div className="stack-md">
            <div className="brass-seal">
              <UnlockIcon width={18} height={18} />
              <span>Unlocked · 2 distinct courses verified</span>
            </div>
            <div className="stack-sm">
              <h2 id="challenge-tasks-heading" className="section-h2">
                Restricted Devnet audit tasks
              </h2>
              {contentState.status === "loaded" && (
                <p className="prose">{contentState.payload.summaryNote}</p>
              )}
            </div>
          </div>

          {contentState.status === "loading" && (
            <div
              className="stack-md"
              role="status"
              aria-busy="true"
              aria-label="Loading challenge tasks"
            >
              <div className="skeleton-line" style={{ width: "44%" }} />
              <div className="skeleton-line" style={{ width: "92%" }} />
            </div>
          )}

          {contentState.status === "loaded" && (
            <div className="stack-md">
              {contentState.payload.tasks.map((task) => {
                const isDone = completedTasks.includes(task.id);
                return (
                  <article key={task.id} className="lesson-row stack-md">
                    <div className="page-header-row" style={{ padding: 0 }}>
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <span className="meta-text mono">
                          Task {task.number} · {task.duration}
                        </span>
                        <h3 className="section-h2">{task.title}</h3>
                      </div>

                      <label className="check-row lab-done-toggle">
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={() => toggleTask(task.id)}
                        />
                        <span>{isDone ? "Checked off" : "Mark complete"}</span>
                      </label>
                    </div>

                    <p className="prose">{task.brief}</p>

                    <div className="stack-sm">
                      <h4 className="panel-h3">Deliverables</h4>
                      <ul className="lab-check-list">
                        {task.deliverables.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </>
  );
}
