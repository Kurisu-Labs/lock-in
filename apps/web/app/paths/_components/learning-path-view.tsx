"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  COURSE_2_PUBLIC_SUMMARY,
  COURSE_2_SLUG,
  LEARNING_PATH_DESCRIPTION,
  LEARNING_PATH_ID,
  LEARNING_PATH_STEP_METADATA,
  LEARNING_PATH_TITLE,
  type LearningPathStepStatus,
  deriveLearningPathAccessFromScenario,
  describeLockedReason,
} from "../../../lib/learning-path";
import { DEFAULT_COURSE_SLUG } from "../../../lib/policy";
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

function StepStatusBadge({
  status,
  accessKind,
}: {
  status: LearningPathStepStatus | null;
  accessKind: "unauthenticated" | "unavailable" | "ready";
}) {
  if (accessKind === "unauthenticated") {
    return (
      <span className="status-badge status-badge-neutral">
        <LockIcon width={14} height={14} />
        <span>Sign in required</span>
      </span>
    );
  }

  if (accessKind === "unavailable") {
    return (
      <span className="status-badge status-badge-danger">
        <AlertIcon width={14} height={14} />
        <span>Status unavailable</span>
      </span>
    );
  }

  if (status === "PASSED") {
    return (
      <span className="status-badge status-badge-success">
        <CheckCircleIcon width={14} height={14} />
        <span>Passed</span>
      </span>
    );
  }

  if (status === "AVAILABLE") {
    return (
      <span className="status-badge status-badge-info">
        <UnlockIcon width={14} height={14} />
        <span>Available</span>
      </span>
    );
  }

  return (
    <span className="status-badge status-badge-neutral">
      <LockIcon width={14} height={14} />
      <span>Locked</span>
    </span>
  );
}

export function LearningPathView() {
  const { mode, scenario, isBusy, openModal, simulateRetrySync } = useMockApp();

  const access = useMemo(
    () => (mode === "mock" ? deriveLearningPathAccessFromScenario(scenario) : null),
    [mode, scenario],
  );
  const stepMap = new Map(
    access?.kind === "ready" ? access.path.steps.map((step) => [step.slug, step]) : [],
  );

  const step1Status = stepMap.get(DEFAULT_COURSE_SLUG)?.status ?? null;
  const step2Status = stepMap.get(COURSE_2_SLUG)?.status ?? null;
  const isCourse2Unlocked = step2Status === "AVAILABLE" || step2Status === "PASSED";
  const passedCount =
    access?.kind === "ready"
      ? access.path.steps.filter((step) => step.status === "PASSED").length
      : 0;
  const progressPercent = Math.round((passedCount / LEARNING_PATH_STEP_METADATA.length) * 100);

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-md"
        aria-labelledby="path-page-heading"
      >
        <TopNavBar variant="hero" />

        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/courses" className="breadcrumb-link">
            Courses
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{LEARNING_PATH_TITLE}</span>
        </nav>

        <div className="stack-sm">
          <span className="section-kicker">Learning path · {LEARNING_PATH_ID}</span>
          <h1 id="path-page-heading" className="display-md">
            {LEARNING_PATH_TITLE}
          </h1>
          <p className="prose">{LEARNING_PATH_DESCRIPTION}</p>
        </div>

        {access?.kind === "ready" && (
          <div className="stack-sm">
            <div className="path-progress-meta">
              <span className="hero-meta-text">
                Path progress: {passedCount} of {LEARNING_PATH_STEP_METADATA.length} steps passed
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
                aria-label="Learning path progress"
              >
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <span
                className="progress-cap"
                title={
                  isCourse2Unlocked
                    ? "Step 02 unlocked"
                    : "Pass Step 01 to unlock Step 02"
                }
              >
                {isCourse2Unlocked ? (
                  <UnlockIcon width={15} height={15} />
                ) : (
                  <LockIcon width={15} height={15} />
                )}
              </span>
            </div>
          </div>
        )}
      </section>

      {access?.kind === "unauthenticated" && (
        <section className="panel stack-md" aria-labelledby="path-signin-heading">
          <div className="stack-sm">
            <span className="status-badge status-badge-neutral">
              <LockIcon width={14} height={14} />
              <span>401 · Wallet sign-in required</span>
            </span>
            <h2 id="path-signin-heading" className="section-h2">
              Sign in to check your path eligibility
            </h2>
            <p className="prose">
              Lock-In checks your active wallet session against approved Solana Devnet cohort
              records before unlocking {COURSE_2_PUBLIC_SUMMARY.title}.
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
            <Link href={`/courses/${DEFAULT_COURSE_SLUG}`} className="btn btn-secondary">
              Preview Step 01
            </Link>
          </div>
        </section>
      )}

      {access?.kind === "unavailable" && (
        <section className="panel stack-md" aria-labelledby="path-error-heading">
          <div className="callout-danger stack-sm" role="alert">
            <div className="feedback-inline-danger">
              <AlertIcon width={18} height={18} />
              <span>503 · Verification temporarily unavailable</span>
            </div>
            <h2 id="path-error-heading" className="panel-h3">
              Could not reach Solana Devnet to verify your prerequisite
            </h2>
            <p className="prose" style={{ margin: 0 }}>
              {access.message} Access is not marked locked during an outage. Retry once Devnet RPC
              responds.
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={simulateRetrySync}
              disabled={isBusy}
            >
              <RefreshIcon width={16} height={16} />
              <span>{isBusy ? "Checking..." : "Retry verification"}</span>
            </button>
            <Link href="/dashboard" className="btn btn-secondary">
              View my progress
            </Link>
          </div>
        </section>
      )}

      {access?.kind === "ready" && isCourse2Unlocked && (
        <section className="panel stack-md" aria-labelledby="path-unlocked-heading">
          <div className="brass-seal">
            <UnlockIcon width={18} height={18} />
            <span>Solana Transaction Lab unlocked</span>
          </div>
          <div className="stack-sm">
            <h2 id="path-unlocked-heading" className="section-h2">
              Prerequisite verified on your active wallet
            </h2>
            <p className="prose">
              Your confirmed <strong>PASS</strong> in {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}{" "}
              satisfies Step 01. You can open the restricted Devnet lab exercises now.
            </p>
          </div>
          <div className="action-row">
            <Link href={COURSE_2_PUBLIC_SUMMARY.coursePath} className="btn btn-primary">
              Open {COURSE_2_PUBLIC_SUMMARY.title}
            </Link>
            <Link href="/dashboard" className="btn btn-secondary">
              View my progress
            </Link>
          </div>
        </section>
      )}

      <section className="panel stack-md" aria-labelledby="path-steps-heading">
        <div className="stack-sm">
          <h2 id="path-steps-heading" className="section-h2">
            Path curriculum (2 steps)
          </h2>
          <p className="prose">
            {access
              ? "Complete Solana Foundations first. A confirmed PASS opens the lab."
              : "Start with Solana Foundations. The lab is in preview."}
          </p>
        </div>

        <ol className="path-steps">
          {LEARNING_PATH_STEP_METADATA.map((meta) => {
            const isStep1 = meta.slug === DEFAULT_COURSE_SLUG;
            const status = isStep1 ? step1Status : step2Status;
            const isStepLocked = status === "LOCKED";
            const isStepPassed = status === "PASSED";
            const isStepAvailable = status === "AVAILABLE";

            return (
              <li key={meta.slug} className="path-step-row">
                <div className="path-step-main stack-sm">
                  <div className="path-step-header">
                    <span
                      className={`path-step-pill ${isStepPassed ? "path-step-pill-done" : ""}`}
                      aria-hidden="true"
                    >
                      Step {meta.stepNumber}
                    </span>
                    {access && <StepStatusBadge status={status} accessKind={access.kind} />}
                  </div>

                  <h3 className="section-h2">
                    <Link href={meta.coursePath} className="catalog-title-link">
                      {meta.title}
                    </Link>
                  </h3>

                  <p className="prose">{meta.description}</p>

                  <p className="meta-text" style={{ margin: 0 }}>
                    {meta.unitLabel} · {meta.durationLabel}
                  </p>

                  {isStepLocked && (
                    <div className="callout-tint stack-sm" style={{ marginTop: 6 }}>
                      <div className="path-inline-note">
                        <InfoIcon width={16} height={16} />
                        <strong>Prerequisite required: {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}</strong>
                      </div>
                      <p className="meta-text" style={{ margin: 0, color: "var(--ink-2)" }}>
                        {describeLockedReason(scenario)}
                      </p>
                    </div>
                  )}

                  {!isStepLocked && (
                    <p className="meta-text" style={{ margin: 0 }}>
                      {meta.requirementNote}
                    </p>
                  )}
                </div>

                <div className="path-step-aside stack-sm">
                  {isStep1 ? (
                    <div className="action-row">
                      {(!access || access.kind === "ready") && !isCourse2Unlocked ? (
                        <Link href={meta.coursePath} className="btn btn-primary">
                          {scenario.data?.commitment
                            ? "Continue Course 1"
                            : "Start Solana Foundations"}
                        </Link>
                      ) : (
                        <Link href={meta.coursePath} className="btn btn-secondary">
                          {isStepPassed ? "Review Course 1" : "Open Course 1"}
                        </Link>
                      )}
                      {scenario.data?.commitment && (
                        <Link href="/dashboard" className="btn btn-tertiary">
                          My progress
                        </Link>
                      )}
                    </div>
                  ) : (
                    <div className="action-row">
                      {isStepAvailable || isStepPassed ? (
                        <Link href={meta.coursePath} className="btn btn-secondary">
                          Go to lab workspace
                        </Link>
                      ) : (
                        <Link href={meta.coursePath} className="btn btn-secondary">
                          Preview lab overview
                        </Link>
                      )}
                    </div>
                  )}

                  <p className="meta-text" style={{ margin: 0 }}>
                    Course ID: <span className="mono">{meta.slug}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        {mode === "mock" && (
          <p className="meta-text" style={{ margin: 0 }}>
            Mock preview: use the bottom-left <strong>Dev: fixture</strong> drawer to test 401 Not
            signed in, Eligible / Active / Settled FAIL (locked), Final PASS / Settled PASS
            (unlocked), and 503 Devnet unavailable.
          </p>
        )}
      </section>
    </>
  );
}
