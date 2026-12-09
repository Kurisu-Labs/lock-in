"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiGetChallengeEligibility } from "../../../lib/client/api";
import { formatUtcDayAndTime, shortenSolanaAddress } from "../../../lib/format";
import { LEARNING_PATH_URL } from "../../../lib/learning-path";
import {
  CHALLENGE_PUBLIC_SUMMARY,
  CHALLENGE_URL,
  type ChallengeAccessState,
  deriveChallengeAccessFromScenario,
  mapChallengeEligibilityApiResponse,
} from "../../../lib/reputation-challenge";
import { TopNavBar } from "../../_components/app-shell";
import {
  AlertIcon,
  CheckCircleIcon,
  InfoIcon,
  LockIcon,
  RefreshIcon,
  UnlockIcon,
} from "../../_components/icons";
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

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-md"
        aria-labelledby="challenges-heading"
      >
        <TopNavBar variant="hero" />

        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href={LEARNING_PATH_URL} className="breadcrumb-link">
            Paths
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Internal Challenges</span>
        </nav>

        <div className="stack-sm">
          <span className="section-kicker">Verified completion history · Reputation utility</span>
          <h1 id="challenges-heading" className="display-md">
            {CHALLENGE_PUBLIC_SUMMARY.title}
          </h1>
          <p className="prose">{CHALLENGE_PUBLIC_SUMMARY.description}</p>
        </div>

        {eligibility && (
          <div className="stack-sm">
            <div className="path-progress-meta">
              <span className="hero-meta-text">
                Verified distinct courses: {eligibility.qualifiedCount} of{" "}
                {eligibility.requiredDistinctCourses}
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
                aria-label="Challenge qualification progress"
              >
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <span
                className="progress-cap"
                title={
                  eligibility.eligible
                    ? "Challenge unlocked"
                    : "Pass 2 distinct courses to unlock"
                }
              >
                {eligibility.eligible ? (
                  <UnlockIcon width={15} height={15} />
                ) : (
                  <LockIcon width={15} height={15} />
                )}
              </span>
            </div>
          </div>
        )}
      </section>

      {isLoading && (
        <section className="panel stack-md" aria-labelledby="challenge-loading-heading">
          <h2 id="challenge-loading-heading" className="panel-h3">
            Checking your verified course completions on Solana Devnet...
          </h2>
          <div
            className="stack-md"
            role="status"
            aria-busy="true"
            aria-label="Loading challenge eligibility"
          >
            <div className="skeleton-line" style={{ width: "40%" }} />
            <div className="skeleton-line" style={{ width: "84%" }} />
          </div>
        </section>
      )}

      {!isLoading && access.kind === "unauthenticated" && (
        <section className="panel stack-md" aria-labelledby="challenge-signin-heading">
          <div className="stack-sm">
            <span className="status-badge status-badge-neutral">
              <LockIcon width={14} height={14} />
              <span>401 · Wallet sign-in required</span>
            </span>
            <h2 id="challenge-signin-heading" className="section-h2">
              Sign in to check your challenge eligibility
            </h2>
            <p className="prose">
              Lock-In counts confirmed PASS outcomes tied to your active wallet session across
              approved cohort policies. Same-course completions are deduplicated so each course
              counts once.
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openModal("connect")}
            >
              Sign in with wallet
            </button>
            <Link href={CHALLENGE_URL} className="btn btn-secondary">
              Preview challenge overview
            </Link>
          </div>
        </section>
      )}

      {!isLoading && access.kind === "unavailable" && (
        <section className="panel stack-md" aria-labelledby="challenge-error-heading">
          <div className="callout-danger stack-sm" role="alert">
            <div className="feedback-inline-danger">
              <AlertIcon width={18} height={18} />
              <span>503 · Eligibility check unavailable</span>
            </div>
            <h2 id="challenge-error-heading" className="panel-h3">
              Could not verify your completion history right now
            </h2>
            <p className="prose" style={{ margin: 0 }}>
              {access.message} Your wallet is not marked ineligible during an RPC outage.
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRefresh}
              disabled={isBusy}
            >
              <RefreshIcon width={16} height={16} />
              <span>Retry verification</span>
            </button>
            <Link href={LEARNING_PATH_URL} className="btn btn-secondary">
              View learning path
            </Link>
          </div>
        </section>
      )}

      {eligibility && (
        <section className="panel stack-lg" aria-labelledby="challenge-status-heading">
          {eligibility.eligible ? (
            <div className="stack-md">
              <div className="brass-seal">
                <UnlockIcon width={18} height={18} />
                <span>Eligible for {eligibility.title}</span>
              </div>
              <div className="stack-sm">
                <h2 id="challenge-status-heading" className="section-h2">
                  Challenge unlocked by your verified completion history
                </h2>
                <p className="prose">{eligibility.requirementMessage}</p>
              </div>
              <div className="action-row">
                <Link href={CHALLENGE_URL} className="btn btn-primary">
                  Enter {eligibility.title}
                </Link>
                <button type="button" className="btn btn-secondary" onClick={handleRefresh}>
                  <RefreshIcon width={16} height={16} />
                  <span>Refresh status</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="stack-md">
              <div className="stack-sm">
                <span className="status-badge status-badge-neutral">
                  <LockIcon width={14} height={14} />
                  <span>
                    Locked · {eligibility.qualifiedCount} of {eligibility.requiredDistinctCourses}{" "}
                    distinct courses
                  </span>
                </span>
                <h2 id="challenge-status-heading" className="section-h2">
                  {eligibility.remainingRequired} more distinct approved course PASS required
                </h2>
                <p className="prose">{eligibility.requirementMessage}</p>
              </div>

              {eligibility.duplicateCompletionsExcluded > 0 && (
                <div className="callout-tint stack-sm">
                  <div className="path-inline-note">
                    <InfoIcon width={16} height={16} />
                    <strong>Duplicate same-course completion excluded</strong>
                  </div>
                  <p className="meta-text" style={{ margin: 0, color: "var(--ink-2)" }}>
                    {eligibility.duplicateCompletionsExcluded} additional verified PASS for a course
                    you already passed was deduplicated. Each distinct course ID counts once.
                  </p>
                </div>
              )}

              <div className="action-row">
                <Link href={LEARNING_PATH_URL} className="btn btn-primary">
                  Continue learning path
                </Link>
                <Link href={CHALLENGE_URL} className="btn btn-secondary">
                  Preview challenge overview
                </Link>
                <button type="button" className="btn btn-tertiary" onClick={handleRefresh}>
                  Refresh status
                </button>
              </div>
            </div>
          )}

          <hr className="section-rule" />

          <div className="stack-md">
            <div className="stack-sm" style={{ gap: 4 }}>
              <h3 className="panel-h3">Verified completions counted ({eligibility.qualifiedCount})</h3>
              <p className="meta-text" style={{ margin: 0 }}>
                Only confirmed FINAL/PASS or SETTLED/PASS outcomes on approved cohort policies for
                your active wallet are counted.
              </p>
            </div>

            {eligibility.countedCourses.length === 0 ? (
              <div className="callout-tint">
                <p className="meta-text" style={{ margin: 0, color: "var(--ink-2)" }}>
                  No verified distinct course PASS outcomes counted on this wallet yet.
                </p>
              </div>
            ) : (
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Commitment PDA</th>
                    <th>Passed (UTC)</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {eligibility.countedCourses.map((course) => (
                    <tr key={course.courseId}>
                      <td data-label="Course">
                        <strong>{course.courseTitle}</strong>
                      </td>
                      <td data-label="Commitment PDA">
                        <Link
                          href={`/verify/${encodeURIComponent(course.commitmentAddress)}`}
                          className="catalog-title-link mono"
                        >
                          {shortenSolanaAddress(course.commitmentAddress, 6, 6)}
                        </Link>
                      </td>
                      <td data-label="Passed (UTC)" className="mono">
                        {formatUtcDayAndTime(course.finalizedAt)}
                      </td>
                      <td data-label="Status">
                        <span className="status-badge status-badge-success">
                          <CheckCircleIcon width={14} height={14} />
                          <span>Counted</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {mode === "mock" && (
            <p className="meta-text" style={{ margin: 0 }}>
              Mock preview: use the bottom-left <strong>Dev: fixture</strong> drawer to compare a
              qualified wallet (<strong>Settled PASS (v2 bonus claimed)</strong> or{" "}
              <strong>Settled PASS (appeal won)</strong>), a wallet with 1 course + 1 excluded
              duplicate (<strong>Settled PASS</strong>), an unqualified wallet (<strong>Eligible</strong>
              ), <strong>401 Not signed in</strong>, and <strong>503 Devnet unavailable</strong>.
            </p>
          )}
        </section>
      )}
    </>
  );
}
