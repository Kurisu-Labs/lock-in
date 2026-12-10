"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { formatDurationFriendly } from "../../../lib/format";
import {
  COURSE_2_PUBLIC_SUMMARY,
  COURSE_2_SLUG,
  LEARNING_PATH_DESCRIPTION,
  LEARNING_PATH_STEP_METADATA,
  LEARNING_PATH_TITLE,
  type LearningPathStepStatus,
  describeLockedReason,
} from "../../../lib/learning-path";
import { DEFAULT_COURSE_SLUG } from "../../../lib/policy";
import { AlertIcon, CheckIcon, LockIcon, RefreshIcon, UnlockIcon } from "../../_components/icons";
import { InfoTip } from "../../_components/info-tip";
import { useMockApp } from "../../_components/mock-provider";

export function LearningPathView() {
  const {
    mode,
    scenario,
    course,
    learningPathAccess: access,
    learningPathLoading,
    sessionRevision,
    isBusy,
    openModal,
    refreshLearningPath,
  } = useMockApp();

  const didMountRefreshRef = useRef(false);
  useEffect(() => {
    if (mode !== "live" || didMountRefreshRef.current) return;
    didMountRefreshRef.current = true;
    if (sessionRevision > 0 && !learningPathLoading) {
      refreshLearningPath();
    }
  }, [learningPathLoading, mode, refreshLearningPath, sessionRevision]);

  const selfPaced = course?.cohort.selfPaced;
  const stepMap = new Map(
    !learningPathLoading && access.kind === "ready"
      ? access.path.steps.map((step) => [step.slug, step])
      : [],
  );

  const step1Status = stepMap.get(DEFAULT_COURSE_SLUG)?.status ?? null;
  const step2Status = stepMap.get(COURSE_2_SLUG)?.status ?? null;
  const isCourse2Unlocked =
    !learningPathLoading && (step2Status === "AVAILABLE" || step2Status === "PASSED");
  const passedCount =
    !learningPathLoading && access.kind === "ready"
      ? access.path.steps.filter((step) => step.status === "PASSED").length
      : 0;
  const progressPercent = Math.round((passedCount / LEARNING_PATH_STEP_METADATA.length) * 100);

  const stepState = (status: LearningPathStepStatus | null) =>
    status === "PASSED" ? "done" : status === "AVAILABLE" ? "current" : "upcoming";

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/paths" className="breadcrumb-link">
          Paths
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{LEARNING_PATH_TITLE}</span>
      </nav>

      <section className="hero-block tint-lilac stack-md" aria-labelledby="path-page-heading">
        <span className="type-band">
          <span className="type-band-tag">Path</span>
          <span>{LEARNING_PATH_STEP_METADATA.length} courses</span>
        </span>
        <h1 id="path-page-heading" className="display-md">
          {LEARNING_PATH_TITLE}
        </h1>
        <p className="lead">{LEARNING_PATH_DESCRIPTION}</p>

        {!learningPathLoading && access.kind === "ready" && (
          <div className="stack-sm" style={{ maxWidth: 520 }}>
            <div className="path-progress-meta">
              <span className="hero-meta-text">
                {passedCount} of {LEARNING_PATH_STEP_METADATA.length} passed
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={refreshLearningPath}
                disabled={isBusy || learningPathLoading}
                aria-label="Refresh path status"
                title="Refresh status"
              >
                <RefreshIcon width={16} height={16} />
              </button>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Learning path progress"
            >
              <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
            </div>
          </div>
        )}
      </section>

      {learningPathLoading && (
        <section className="panel stack-sm" role="status" aria-busy="true">
          <span className="meta-text">Checking your path on Devnet…</span>
          <div className="skeleton-line" style={{ width: "60%" }} />
        </section>
      )}

      {!learningPathLoading && access.kind === "unauthenticated" && (
        <div className="callout callout-info" role="status">
          <LockIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <span>
              <strong>Sign in to track this path.</strong>{" "}
              <InfoTip label="path sign-in">{access.message}</InfoTip>
            </span>
            <button type="button" className="btn btn-primary" onClick={() => openModal("connect")}>
              Sign in with Phantom
            </button>
          </div>
        </div>
      )}

      {!learningPathLoading && access.kind === "unavailable" && (
        <div className="callout callout-warning" role="alert">
          <AlertIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <span>
              <strong>Devnet did not answer. Nothing is locked.</strong>{" "}
              <InfoTip label="Devnet outage">{access.message}</InfoTip>
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={refreshLearningPath}
              disabled={isBusy || learningPathLoading}
            >
              <RefreshIcon width={16} height={16} />
              <span>{isBusy || learningPathLoading ? "Checking…" : "Try again"}</span>
            </button>
          </div>
        </div>
      )}

      {!learningPathLoading && access.kind === "ready" && isCourse2Unlocked && (
        <div className="callout callout-success" role="status">
          <UnlockIcon width={20} height={20} />
          <div className="page-header-row" style={{ flex: 1, alignItems: "center" }}>
            <strong>{COURSE_2_PUBLIC_SUMMARY.title} is open for your wallet.</strong>
            <Link href={COURSE_2_PUBLIC_SUMMARY.coursePath} className="btn btn-primary">
              Open the lab
            </Link>
          </div>
        </div>
      )}

      <section className="stack-md" aria-labelledby="path-steps-heading">
        <h2 id="path-steps-heading" className="section-h2">
          Steps
        </h2>
        <ol className="path-step-list">
          {LEARNING_PATH_STEP_METADATA.map((meta, index) => {
            const isStep1 = meta.slug === DEFAULT_COURSE_SLUG;
            const status = learningPathLoading ? null : isStep1 ? step1Status : step2Status;
            const state = stepState(status);
            const isStepPassed = status === "PASSED";
            const isStepLocked = status === "LOCKED";
            const duration =
              mode === "live" && isStep1
                ? selfPaced
                  ? formatDurationFriendly(selfPaced.courseDurationSeconds)
                  : null
                : meta.durationLabel;

            let action: { href: string; label: string; primary: boolean };
            if (isStep1) {
              action = isStepPassed
                ? { href: meta.coursePath, label: "Review course", primary: false }
                : {
                    href: meta.coursePath,
                    label: scenario.data?.commitment ? "Continue course" : "Open course",
                    primary: access.kind === "ready" && !isCourse2Unlocked,
                  };
            } else {
              action =
                isCourse2Unlocked
                  ? { href: meta.coursePath, label: "Open lab", primary: false }
                  : { href: meta.coursePath, label: "Preview lab", primary: false };
            }

            return (
              <li key={meta.slug} className="card path-step-card" data-state={state}>
                <span className="step-mark" aria-hidden="true">
                  {isStepPassed ? (
                    <CheckIcon width={16} height={16} />
                  ) : isStepLocked ? (
                    <LockIcon width={14} height={14} />
                  ) : (
                    index + 1
                  )}
                </span>
                <div className="stack-xs" style={{ minWidth: 0 }}>
                  <h3 className="panel-h3">
                    <Link href={meta.coursePath} className="catalog-title-link">
                      {meta.title}
                    </Link>
                  </h3>
                  <span className="meta-text" style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                    {meta.unitLabel}
                    {duration && ` · ${duration}`}
                    <InfoTip label={`${meta.title} requirement`}>
                      {isStepLocked ? describeLockedReason(scenario) : meta.requirementNote}
                    </InfoTip>
                  </span>
                </div>
                <div className="path-step-side">
                  {status && access.kind === "ready" && (
                    <span className="status-badge status-badge-neutral">
                      {isStepPassed ? "Passed" : isStepLocked ? "Locked" : "Available"}
                    </span>
                  )}
                  <Link href={action.href} className={action.primary ? "btn btn-primary" : "btn btn-secondary"}>
                    {action.label}
                  </Link>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
