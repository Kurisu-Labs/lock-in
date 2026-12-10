"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiGetChallengeEligibility } from "../../../lib/client/api";
import { formatUtcDayAndTime } from "../../../lib/format";
import { LEARNING_PATH_URL } from "../../../lib/learning-path";
import {
  CHALLENGE_PUBLIC_SUMMARY,
  CHALLENGE_URL,
  type ChallengeAccessState,
  deriveChallengeAccessFromScenario,
  mapChallengeEligibilityApiResponse,
} from "../../../lib/reputation-challenge";
import {
  AlertIcon,
  CheckIcon,
  LockIcon,
  RefreshIcon,
  SealIcon,
  SummitIcon,
  UnlockIcon,
} from "../../_components/icons";
import { InfoTip } from "../../_components/info-tip";
import { useMockApp } from "../../_components/mock-provider";

export function ChallengeEligibilityView() {
  const { mode, scenario, sessionRevision, isBusy, openModal, simulateRetrySync } = useMockApp();
  const [liveAccess, setLiveAccess] = useState<ChallengeAccessState | null>(null);
  const [liveLoading, setLiveLoading] = useState(mode === "live");
  const requestIdRef = useRef(0);

  const fetchLiveEligibility = useCallback(() => {
    if (mode !== "live") return;
    const requestId = ++requestIdRef.current;
    setLiveLoading(true);

    void apiGetChallengeEligibility().then((res) => {
      if (requestId !== requestIdRef.current) return;
      setLiveAccess(mapChallengeEligibilityApiResponse(res));
      setLiveLoading(false);
    });
  }, [mode]);

  useEffect(() => {
    if (mode !== "live") return;
    const triggerRevision = sessionRevision;
    if (triggerRevision >= 0) {
      fetchLiveEligibility();
    }
    return () => {
      requestIdRef.current += 1;
    };
  }, [fetchLiveEligibility, mode, sessionRevision]);

  const access: ChallengeAccessState =
    mode === "live"
      ? (liveAccess ?? {
          kind: "unauthenticated",
          status: 401,
          message: "Sign in with your wallet.",
        })
      : deriveChallengeAccessFromScenario(scenario);

  const isLoading = mode === "live" && liveLoading;
  const eligibility = !isLoading && access.kind === "ready" ? access.eligibility : null;
  const progressPercent = eligibility
    ? Math.min(
        100,
        Math.round((eligibility.qualifiedCount / eligibility.requiredDistinctCourses) * 100),
      )
    : 0;

  const handleRefresh = () => {
    if (mode === "live") {
      fetchLiveEligibility();
    } else {
      simulateRetrySync();
    }
  };

  const required = eligibility?.requiredDistinctCourses ?? 2;
  const qualified = eligibility?.qualifiedCount ?? 0;

  return (
    <>
      <section className="panel panel-hero panel-hero-compact stack-sm" aria-labelledby="challenges-heading">
        <h1 id="challenges-heading" className="display-md">
          Challenges
        </h1>
        <p className="lead">Harder tasks that open with verified passes.</p>
      </section>

      {isLoading && (
        <section className="panel stack-sm" role="status" aria-busy="true">
          <span className="meta-text">Checking your verified passes on Devnet…</span>
          <div className="skeleton-line" style={{ width: "60%" }} />
        </section>
      )}

      {!isLoading && access.kind === "unauthenticated" && (
        <div className="callout callout-info" role="status">
          <LockIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <span>
              <strong>Sign in to see if you qualify.</strong>{" "}
              <InfoTip label="how passes count">
                Confirmed passes on your wallet count, one per course.
              </InfoTip>
            </span>
            <button type="button" className="btn btn-primary" onClick={() => openModal("connect")}>
              Sign in with Phantom
            </button>
          </div>
        </div>
      )}

      {!isLoading && access.kind === "unavailable" && (
        <div className="callout callout-warning" role="alert">
          <AlertIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <span>
              <strong>Devnet did not answer. Nothing is locked.</strong>{" "}
              <InfoTip label="Devnet outage">{access.message}</InfoTip>
            </span>
            <button type="button" className="btn btn-secondary" onClick={handleRefresh} disabled={isBusy}>
              <RefreshIcon width={16} height={16} />
              <span>Try again</span>
            </button>
          </div>
        </div>
      )}

      <div className="split-8-4">
        <article className="card card-link course-card tint-apricot">
          <div className="course-card-band">
            <span>Challenge · {required} passes needed</span>
            {eligibility && (
              <span className="status-badge status-badge-neutral">
                {eligibility.eligible ? (
                  <UnlockIcon width={14} height={14} />
                ) : (
                  <LockIcon width={14} height={14} />
                )}
                <span>{eligibility.eligible ? "Open" : `${qualified} of ${required}`}</span>
              </span>
            )}
          </div>
          <div className="course-card-body">
            <h2 className="course-card-title">
              <Link href={CHALLENGE_URL} className="stretched-link">
                {CHALLENGE_PUBLIC_SUMMARY.title}
              </Link>
            </h2>
            <p className="course-card-summary">{CHALLENGE_PUBLIC_SUMMARY.description}</p>
            {eligibility && (
              <div className="stack-xs" style={{ marginTop: 8 }}>
                <span className="meta-text">
                  {eligibility.eligible
                    ? "You qualify. Open the challenge."
                    : `${eligibility.remainingRequired} more verified ${eligibility.remainingRequired === 1 ? "pass" : "passes"} to go`}
                </span>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-valuenow={progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Challenge qualification progress"
                >
                  <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
              </div>
            )}
          </div>
          <div className="course-card-meta">
            <span className="course-card-meta-item">
              <SummitIcon width={16} height={16} />
              Distinct courses only
            </span>
          </div>
        </article>

        <aside className="side-card" aria-labelledby="counted-heading">
          <div className="page-header-row" style={{ alignItems: "center", flexWrap: "nowrap" }}>
            <h2 id="counted-heading" className="side-card-title">
              <span className="icon-chip icon-chip-sm tint-mint" aria-hidden="true">
                <SealIcon width={16} height={16} />
              </span>
              Your verified passes
              <InfoTip label="verified passes">
                Only final or settled passes on approved courses count. A second pass in the same
                course counts once.
              </InfoTip>
            </h2>
            {eligibility && (
              <button
                type="button"
                className="icon-btn"
                onClick={handleRefresh}
                aria-label="Refresh challenge status"
                title="Refresh status"
              >
                <RefreshIcon width={16} height={16} />
              </button>
            )}
          </div>

          {!eligibility || eligibility.countedCourses.length === 0 ? (
            <p className="meta-text">None yet.</p>
          ) : (
            <ul className="kv-list" style={{ listStyle: "none" }}>
              {eligibility.countedCourses.map((course) => (
                <li key={course.courseId} className="kv-row">
                  <span>
                    <CheckIcon width={14} height={14} /> <strong>{course.courseTitle}</strong>
                  </span>
                  <Link
                    href={`/verify/${encodeURIComponent(course.commitmentAddress)}`}
                    className="meta-text"
                    title={formatUtcDayAndTime(course.finalizedAt)}
                  >
                    Proof
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {eligibility && eligibility.duplicateCompletionsExcluded > 0 && (
            <p className="meta-text">
              {eligibility.duplicateCompletionsExcluded} repeat pass not counted.
            </p>
          )}

          {eligibility && !eligibility.eligible && (
            <Link href={LEARNING_PATH_URL} className="btn btn-secondary btn-block">
              Continue the path
            </Link>
          )}
        </aside>
      </div>
    </>
  );
}
