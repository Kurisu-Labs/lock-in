"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  COURSE_2_PUBLIC_SUMMARY,
  LEARNING_PATH_URL,
  type RestrictedTransactionLabPayload,
  deriveLearningPathAccessFromScenario,
  describeLockedReason,
  isCourse2Accessible,
  loadRestrictedTransactionLabMock,
} from "../../../lib/learning-path";
import { TopNavBar } from "../../_components/app-shell";
import {
  AlertIcon,
  CheckCircleIcon,
  LockIcon,
  RefreshIcon,
  UnlockIcon,
} from "../../_components/icons";
import { useMockApp } from "../../_components/mock-provider";

type LabLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; payload: RestrictedTransactionLabPayload }
  | { status: "error"; message: string };

export function TransactionLabWorkspace() {
  const { mode, scenario, isBusy, openModal, simulateRetrySync } = useMockApp();
  const [labState, setLabState] = useState<LabLoadState>({ status: "idle" });
  const [completedExercises, setCompletedExercises] = useState<string[]>([]);

  const access = useMemo(
    () => deriveLearningPathAccessFromScenario(scenario),
    [scenario],
  );
  const canLoadRestrictedLab = isCourse2Accessible(access);

  useEffect(() => {
    let cancelled = false;

    if (!canLoadRestrictedLab) {
      setLabState({ status: "idle" });
      return () => {
        cancelled = true;
      };
    }

    setLabState({ status: "loading" });

    void loadRestrictedTransactionLabMock(access).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setLabState({ status: "loaded", payload: result.payload });
      } else {
        setLabState({ status: "error", message: result.message });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [access, canLoadRestrictedLab]);

  const toggleExercise = (exerciseId: string) => {
    setCompletedExercises((prev) =>
      prev.includes(exerciseId)
        ? prev.filter((item) => item !== exerciseId)
        : [...prev, exerciseId],
    );
  };

  const totalExercises = COURSE_2_PUBLIC_SUMMARY.exerciseCount;
  const completedCount = completedExercises.length;
  const progressPercent = Math.round((completedCount / totalExercises) * 100);
  const allExercisesDone = completedCount === totalExercises;

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-md"
        aria-labelledby="lab-course-heading"
      >
        <TopNavBar variant="hero" />

        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href={LEARNING_PATH_URL} className="breadcrumb-link">
            {COURSE_2_PUBLIC_SUMMARY.learningPathTitle}
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{COURSE_2_PUBLIC_SUMMARY.title}</span>
        </nav>

        <div className="stack-sm">
          <div className="path-step-header">
            <span className="path-step-pill">Step 02</span>
            {access.kind === "unauthenticated" && (
              <span className="status-badge status-badge-neutral">
                <LockIcon width={14} height={14} />
                <span>Sign in required</span>
              </span>
            )}
            {access.kind === "unavailable" && (
              <span className="status-badge status-badge-danger">
                <AlertIcon width={14} height={14} />
                <span>503 · Check unavailable</span>
              </span>
            )}
            {access.kind === "ready" && !canLoadRestrictedLab && (
              <span className="status-badge status-badge-neutral">
                <LockIcon width={14} height={14} />
                <span>Locked</span>
              </span>
            )}
            {access.kind === "ready" && canLoadRestrictedLab && (
              <span className="status-badge status-badge-info">
                <UnlockIcon width={14} height={14} />
                <span>Available</span>
              </span>
            )}
          </div>

          <h1 id="lab-course-heading" className="display-md">
            {COURSE_2_PUBLIC_SUMMARY.title}
          </h1>
          <p className="prose">{COURSE_2_PUBLIC_SUMMARY.description}</p>
        </div>

        <p className="hero-meta-text" style={{ margin: 0 }}>
          {COURSE_2_PUBLIC_SUMMARY.exerciseCount} hands-on lab exercises ·{" "}
          {COURSE_2_PUBLIC_SUMMARY.durationLabel} · Prerequisite:{" "}
          {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle} (confirmed PASS)
        </p>

        {canLoadRestrictedLab && (
          <div className="stack-sm">
            <div className="path-progress-meta">
              <span className="hero-meta-text">
                Lab checklist: {completedCount} of {totalExercises} exercises checked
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
                aria-label="Lab exercise progress"
              >
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <span
                className="progress-cap"
                title={allExercisesDone ? "All lab exercises checked" : "Complete all 3 exercises"}
              >
                {allExercisesDone ? (
                  <CheckCircleIcon width={15} height={15} />
                ) : (
                  <UnlockIcon width={15} height={15} />
                )}
              </span>
            </div>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="lab-overview-heading">
        <div className="split-8-4">
          <div className="stack-md">
            <div className="stack-sm">
              <span className="section-kicker">Public course overview</span>
              <h2 id="lab-overview-heading" className="section-h2">
                What this lab covers
              </h2>
              <p className="prose">
                This summary is public. Full exercise instructions, RPC scripts, and verification
                checklists load only after your wallet passes the Step 01 prerequisite check.
              </p>
            </div>

            <ol className="lab-outline-list">
              {COURSE_2_PUBLIC_SUMMARY.publicOutline.map((item) => (
                <li key={item.number} className="lab-outline-row">
                  <span className="mono meta-text">{item.number}</span>
                  <span className="lab-outline-title">{item.title}</span>
                  <span className="meta-text">{item.duration}</span>
                </li>
              ))}
            </ol>
          </div>

          <aside className="deposit-slip" aria-label="Access requirements">
            <div className="stack-sm" style={{ gap: 4 }}>
              <span className="section-kicker">Access policy</span>
              <h2 className="panel-h3">Prerequisite check</h2>
            </div>

            <dl className="kv-list">
              <div className="kv-row">
                <dt>Required course</dt>
                <dd>{COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}</dd>
              </div>
              <div className="kv-row">
                <dt>Accepted status</dt>
                <dd className="mono">FINAL / SETTLED PASS</dd>
              </div>
              <div className="kv-row">
                <dt>Deposit for lab</dt>
                <dd>None (Sprint 1 reading lab)</dd>
              </div>
            </dl>

            <Link href={LEARNING_PATH_URL} className="btn btn-secondary" style={{ width: "100%" }}>
              Back to learning path
            </Link>
          </aside>
        </div>
      </section>

      {access.kind === "unauthenticated" && (
        <section className="panel stack-md" aria-labelledby="lab-gate-signin-heading">
          <div className="stack-sm">
            <span className="status-badge status-badge-neutral">
              <LockIcon width={14} height={14} />
              <span>401 · Restricted lab content</span>
            </span>
            <h2 id="lab-gate-signin-heading" className="section-h2">
              Sign in to unlock the lab exercises
            </h2>
            <p className="prose">
              Sign in with the wallet that completed {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}
              . Restricted lab exercises are withheld until your session is verified.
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
            <Link href={LEARNING_PATH_URL} className="btn btn-secondary">
              View learning path
            </Link>
          </div>
        </section>
      )}

      {access.kind === "unavailable" && (
        <section className="panel stack-md" aria-labelledby="lab-gate-error-heading">
          <div className="callout-danger stack-sm" role="alert">
            <div className="feedback-inline-danger">
              <AlertIcon width={18} height={18} />
              <span>503 · Prerequisite verification unavailable</span>
            </div>
            <h2 id="lab-gate-error-heading" className="panel-h3">
              Cannot verify your Solana Foundations PASS right now
            </h2>
            <p className="prose" style={{ margin: 0 }}>
              {access.message} Restricted lab content stays hidden until verification succeeds.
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
            <Link href={LEARNING_PATH_URL} className="btn btn-secondary">
              Back to learning path
            </Link>
          </div>
        </section>
      )}

      {access.kind === "ready" && !canLoadRestrictedLab && (
        <section className="panel stack-md" aria-labelledby="lab-gate-locked-heading">
          <div className="stack-sm">
            <span className="status-badge status-badge-neutral">
              <LockIcon width={14} height={14} />
              <span>Locked · Prerequisite not met</span>
            </span>
            <h2 id="lab-gate-locked-heading" className="section-h2">
              Pass {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle} first
            </h2>
            <p className="prose">{describeLockedReason(scenario)}</p>
          </div>

          <div className="callout-tint stack-sm">
            <p className="panel-h3" style={{ margin: 0 }}>
              How to unlock this lab
            </p>
            <p className="meta-text" style={{ margin: 0, color: "var(--ink-2)" }}>
              1. Complete lessons and submit your graded work in{" "}
              {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}. 2. Wait for a confirmed{" "}
              <span className="mono">FINAL/PASS</span> or{" "}
              <span className="mono">SETTLED/PASS</span> outcome on Solana Devnet. 3. Return here
              with the same wallet session.
            </p>
          </div>

          <div className="action-row">
            <Link
              href={`/courses/${COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseSlug}`}
              className="btn btn-primary"
            >
              Go to {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}
            </Link>
            <Link href={LEARNING_PATH_URL} className="btn btn-secondary">
              View learning path
            </Link>
          </div>
        </section>
      )}

      {access.kind === "ready" && canLoadRestrictedLab && (
        <section className="panel stack-lg" aria-labelledby="lab-exercises-heading">
          <div className="stack-md">
            <div className="brass-seal">
              <UnlockIcon width={18} height={18} />
              <span>Unlocked via {COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle} PASS</span>
            </div>

            <div className="stack-sm">
              <h2 id="lab-exercises-heading" className="section-h2">
                Restricted Devnet lab exercises
              </h2>
              {labState.status === "loaded" && (
                <p className="prose">{labState.payload.summaryNote}</p>
              )}
            </div>
          </div>

          {labState.status === "loading" && (
            <div
              className="stack-md"
              role="status"
              aria-busy="true"
              aria-label="Loading lab exercises"
            >
              <div className="skeleton-line" style={{ width: "42%" }} />
              <div className="skeleton-line" style={{ width: "100%" }} />
              <div className="skeleton-line" style={{ width: "86%" }} />
            </div>
          )}

          {labState.status === "error" && (
            <div className="callout-danger stack-sm" role="alert">
              <div className="feedback-inline-danger">
                <AlertIcon width={18} height={18} />
                <span>Could not load restricted lab content</span>
              </div>
              <p className="prose" style={{ margin: 0 }}>
                {labState.message}
              </p>
            </div>
          )}

          {labState.status === "loaded" && (
            <div className="stack-md">
              {labState.payload.exercises.map((exercise) => {
                const isDone = completedExercises.includes(exercise.id);
                return (
                  <article key={exercise.id} className="lesson-row stack-md">
                    <div className="page-header-row" style={{ padding: 0 }}>
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <span className="meta-text mono">
                          Exercise {exercise.number} · {exercise.duration}
                        </span>
                        <h3 className="section-h2">{exercise.title}</h3>
                      </div>

                      <label className="check-row lab-done-toggle">
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={() => toggleExercise(exercise.id)}
                        />
                        <span>{isDone ? "Checked off" : "Mark complete"}</span>
                      </label>
                    </div>

                    <p className="prose">{exercise.objective}</p>

                    <div className="stack-sm">
                      <h4 className="panel-h3">Steps</h4>
                      <ol className="lab-step-list">
                        {exercise.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    </div>

                    <pre className="code-block">
                      <code>{exercise.commandSnippet}</code>
                    </pre>

                    <div className="stack-sm">
                      <h4 className="panel-h3">Verification checklist</h4>
                      <ul className="lab-check-list">
                        {exercise.verificationChecklist.map((check) => (
                          <li key={check}>{check}</li>
                        ))}
                      </ul>
                    </div>
                  </article>
                );
              })}

              <p className="meta-text" style={{ margin: 0 }}>
                Lab module <span className="mono">{labState.payload.labVersion}</span> loaded after
                access verification{mode === "mock" ? " (mock dynamic module; B1-04 wires server fetch)" : ""}.
              </p>
            </div>
          )}
        </section>
      )}
    </>
  );
}
