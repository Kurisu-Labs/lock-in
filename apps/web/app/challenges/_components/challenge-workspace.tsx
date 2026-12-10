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
import {
  AlertIcon,
  LockIcon,
  RefreshIcon,
  SealIcon,
  UnlockIcon,
} from "../../_components/icons";
import { InfoTip } from "../../_components/info-tip";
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

  const gateChip =
    effectiveGate === "unlocked"
      ? { icon: <UnlockIcon width={14} height={14} />, label: "Qualified" }
      : effectiveGate === "locked"
        ? { icon: <LockIcon width={14} height={14} />, label: "Locked" }
        : effectiveGate === "unauthenticated"
          ? { icon: <LockIcon width={14} height={14} />, label: "Sign in required" }
          : effectiveGate === "unavailable"
            ? { icon: <AlertIcon width={14} height={14} />, label: "Check unavailable" }
            : null;

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/challenges" className="breadcrumb-link">
          Challenges
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{CHALLENGE_PUBLIC_SUMMARY.title}</span>
      </nav>

      <section className="hero-block tint-apricot stack-md" aria-labelledby="challenge-detail-heading">
        <span className="type-band">
          <span className="type-band-tag">Challenge</span>
          <span>
            {CHALLENGE_PUBLIC_SUMMARY.taskCount} tasks · {CHALLENGE_PUBLIC_SUMMARY.durationLabel}
          </span>
          {gateChip && (
            <span className="status-badge status-badge-neutral">
              {gateChip.icon}
              <span>{gateChip.label}</span>
            </span>
          )}
        </span>
        <h1 id="challenge-detail-heading" className="display-md">
          {CHALLENGE_PUBLIC_SUMMARY.title}
        </h1>
        <p className="lead">{CHALLENGE_PUBLIC_SUMMARY.description}</p>

        {effectiveGate === "unlocked" && contentState.status === "loaded" && (
          <div className="stack-xs" style={{ maxWidth: 520 }}>
            <span className="hero-meta-text">
              {completedCount} of {totalTasks} tasks checked
            </span>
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
          </div>
        )}
      </section>

      {effectiveGate === "loading" && (
        <section className="panel stack-sm" role="status" aria-busy="true">
          <span className="meta-text">Checking your verified passes…</span>
          <div className="skeleton-line" style={{ width: "60%" }} />
        </section>
      )}

      {effectiveGate === "unauthenticated" && (
        <div className="callout callout-info" role="status">
          <LockIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <span>
              <strong>Sign in to open the tasks.</strong>{" "}
              <InfoTip label="challenge sign-in">{statusMessage}</InfoTip>
            </span>
            <button type="button" className="btn btn-primary" onClick={() => openModal("connect")}>
              Sign in with Phantom
            </button>
          </div>
        </div>
      )}

      {effectiveGate === "unavailable" && (
        <div className="callout callout-warning" role="alert">
          <AlertIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <span>
              <strong>Devnet did not answer. Tasks stay hidden for now.</strong>{" "}
              <InfoTip label="Devnet outage">{statusMessage}</InfoTip>
            </span>
            <button type="button" className="btn btn-secondary" onClick={handleRetry} disabled={isBusy}>
              <RefreshIcon width={16} height={16} />
              <span>Try again</span>
            </button>
          </div>
        </div>
      )}

      {effectiveGate === "locked" && (
        <div className="callout callout-info" role="status">
          <LockIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <span>
              <strong>Pass {CHALLENGE_PUBLIC_SUMMARY.requiredDistinctCourses} different courses first.</strong>{" "}
              <InfoTip label="challenge requirement">{statusMessage}</InfoTip>
            </span>
            <span className="action-row">
              <button
                type="button"
                className="icon-btn"
                onClick={handleRetry}
                aria-label="Refresh challenge status"
                title="Refresh status"
              >
                <RefreshIcon width={16} height={16} />
              </button>
              <Link href={LEARNING_PATH_URL} className="btn btn-primary">
                Continue the path
              </Link>
            </span>
          </div>
        </div>
      )}

      <div className="split-8-4">
        <section className="panel stack-md" aria-labelledby="challenge-tasks-heading">
          <h2 id="challenge-tasks-heading" className="section-h2">
            Tasks
          </h2>

          {effectiveGate === "unlocked" && contentState.status === "loading" && (
            <div className="stack-sm" role="status" aria-busy="true">
              <div className="skeleton-line" style={{ width: "44%" }} />
              <div className="skeleton-line" style={{ width: "92%" }} />
            </div>
          )}

          {effectiveGate === "unlocked" && contentState.status === "loaded" ? (
            <div className="stack-md">
              {contentState.payload.tasks.map((task) => {
                const isDone = completedTasks.includes(task.id);
                return (
                  <article key={task.id} className="lesson-row stack-sm">
                    <div className="page-header-row" style={{ alignItems: "center" }}>
                      <div className="stack-xs">
                        <span className="meta-text mono">
                          Task {task.number} · {task.duration}
                        </span>
                        <h3 className="panel-h3">{task.title}</h3>
                      </div>
                      <label className="check-row lab-done-toggle">
                        <input type="checkbox" checked={isDone} onChange={() => toggleTask(task.id)} />
                        <span>{isDone ? "Done" : "Mark done"}</span>
                      </label>
                    </div>
                    <p className="prose">{task.brief}</p>
                    <ul className="lab-check-list">
                      {task.deliverables.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          ) : (
            <ol className="lab-outline-list">
              {CHALLENGE_PUBLIC_SUMMARY.publicOutline.map((item) => (
                <li key={item.number} className="lab-outline-row">
                  <span className="mono meta-text">{item.number}</span>
                  <span className="lab-outline-title">{item.title}</span>
                  <span className="meta-text">{item.duration}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="side-card" aria-labelledby="qualify-heading">
          <h2 id="qualify-heading" className="side-card-title">
            <span className="icon-chip icon-chip-sm tint-mint" aria-hidden="true">
              <SealIcon width={16} height={16} />
            </span>
            To qualify
            <InfoTip label="qualification">
              The server checks your passes before showing the tasks. A second pass in the same
              course counts once.
            </InfoTip>
          </h2>
          <dl className="kv-list">
            <div className="kv-row">
              <dt>Verified passes</dt>
              <dd className="mono">{CHALLENGE_PUBLIC_SUMMARY.requiredDistinctCourses} courses</dd>
            </div>
            <div className="kv-row">
              <dt>Same course twice</dt>
              <dd>Counts once</dd>
            </div>
          </dl>
          <Link href="/challenges" className="btn btn-secondary btn-block">
            See your passes
          </Link>
        </aside>
      </div>
    </>
  );
}
