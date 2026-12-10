"use client";

import Link from "next/link";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  COURSE_MODULES,
  GRADED_QUESTIONS,
  PRACTICE_QUESTIONS,
  RUBRIC_CRITERIA,
} from "../../../lib/course-content";
import { formatUsdcAmount } from "../../../lib/format";
import {
  SUBMISSION_FIXTURES,
  type CourseCatalogItem,
  getEnrollmentWindow,
} from "../../../lib/policy";
import { StatusChip, commitmentStatus } from "../../_components/commitment-status";
import { courseTint } from "../../_components/course-catalog";
import {
  AlertIcon,
  BookIcon,
  CheckCircleIcon,
  ChecklistIcon,
  ClipboardIcon,
  ClockIcon,
  LockIcon,
  RouteIcon,
  UnlockIcon,
  UploadIcon,
} from "../../_components/icons";
import { TermsPanel } from "../../_components/terms-panel";
import { CoursePolicyStatus } from "../../_components/course-policy-status";
import { useMockApp } from "../../_components/mock-provider";
import { CopyButton, DeadlineValue } from "../../_components/ui-primitives";

type CourseTab = "modules" | "practice" | "rubric" | "submit";

const SECTION_PARAM: Record<CourseTab, string> = {
  modules: "lessons",
  practice: "quiz",
  rubric: "guide",
  submit: "submit",
};

function tabFromSearch(search: string): CourseTab | null {
  const value = new URLSearchParams(search).get("section");
  const match = (Object.keys(SECTION_PARAM) as CourseTab[]).find((tab) => SECTION_PARAM[tab] === value);
  return match ?? null;
}

export function CourseWorkspace({ courseItem }: { courseItem: CourseCatalogItem }) {
  const {
    mode,
    course: liveCourse,
    scenario,
    enrollmentPaused,
    submissionMockMode,
    completedModules,
    lastReceipt,
    openModal,
    toggleModuleComplete,
    setLastReceipt,
    simulateRetrySync,
    submitWork,
  } = useMockApp();

  const [activeTab, setActiveTabState] = useState<CourseTab>("modules");

  // Each section has its own URL (?section=) so refresh and Back restore it (DESIGN.md 8).
  useEffect(() => {
    const fromUrl = tabFromSearch(window.location.search);
    if (fromUrl) setActiveTabState(fromUrl);
  }, []);

  const setActiveTab = (tab: CourseTab) => {
    setActiveTabState(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("section", SECTION_PARAM[tab]);
    window.history.replaceState(null, "", url);
  };
  const [practiceAnswers, setPracticeAnswers] = useState<Record<string, string>>({});
  const [practiceChecked, setPracticeChecked] = useState(false);

  const [gradedAnswers, setGradedAnswers] = useState<Record<string, string>>({});
  const [artifactUrl, setArtifactUrl] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [replayNotice, setReplayNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    mode === "live" && typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : SUBMISSION_FIXTURES.accepted.request.headers["Idempotency-Key"],
  );

  const course = mode === "live" ? liveCourse : courseItem.course;
  if (!course) return <CoursePolicyStatus title={courseItem.course.title} />;
  const { cohort } = course;
  const assessment = course.assessment;
  const quizOnly = assessment?.requiresArtifact === false;
  const principal = formatUsdcAmount(cohort.openingPreview.principal, cohort.decimals);
  const commitment = scenario.data?.commitment ?? null;
  const isSignedIn = scenario.status !== 401;
  const isUnavailable = scenario.status === 503;
  const canStart = mode === "live" && !enrollmentPaused &&
    cohort.openCourse?.canReserveBonus !== false &&
    getEnrollmentWindow(cohort, Date.now()) === "open" && (!isSignedIn || scenario.data?.canEnroll);

  const progressPercent = Math.round((completedModules.length / COURSE_MODULES.length) * 100);
  const allModulesDone = completedModules.length === COURSE_MODULES.length;

  const canSubmitGraded =
    commitment?.state === "ACTIVE" && Boolean(commitment.submissionStatus.canSubmit);

  const sections: { id: CourseTab; label: string; state: string; icon: ReactNode; tint: string }[] = [
    {
      id: "modules",
      label: "Lessons",
      state: `${completedModules.length} of ${COURSE_MODULES.length} read`,
      icon: <BookIcon width={16} height={16} />,
      tint: "tint-sky",
    },
    {
      id: "practice",
      label: "Practice quiz",
      state: "Free, never uses a try",
      icon: <ChecklistIcon width={16} height={16} />,
      tint: "tint-mint",
    },
    {
      id: "rubric",
      label: "Passing guide",
      state: quizOnly
        ? `Pass with ${assessment?.passingScore} of ${assessment?.totalQuestions}`
        : `${RUBRIC_CRITERIA.length} parts reviewed`,
      icon: <ClipboardIcon width={16} height={16} />,
      tint: "tint-lilac",
    },
    {
      id: "submit",
      label: "Submit work",
      state: !isSignedIn
        ? "Sign in first"
        : !commitment
          ? "Needs a locked deposit"
          : canSubmitGraded
            ? `${commitment.submissionStatus.attemptsUsed} of ${cohort.maxAttempts} tries used`
            : "Closed for this course",
      icon: <UploadIcon width={16} height={16} />,
      tint: "tint-apricot",
    },
  ];

  const handleGradedSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setSubmitErrorCode(null);
    setReplayNotice(null);
    setLastReceipt(null);

    const unanswered = GRADED_QUESTIONS.filter((q) => !gradedAnswers[q.questionId]);
    if (unanswered.length > 0) {
      setSubmitError("Please answer all 3 questions before submitting.");
      return;
    }

    const trimmedUrl = quizOnly ? "" : artifactUrl.trim();
    if (trimmedUrl.length > 0 && !trimmedUrl.startsWith("https://")) {
      setSubmitError("Project link must start with https://");
      return;
    }

    setSubmitting(true);
    try {
      const answers = GRADED_QUESTIONS.map((q) => ({
        questionId: q.questionId,
        optionId: gradedAnswers[q.questionId],
      }));
      const result = await submitWork({
        idempotencyKey,
        answers,
        ...(trimmedUrl.length > 0 ? { artifactUrl: trimmedUrl } : {}),
      });
      if (!result.ok) {
        setSubmitError(result.message);
        setSubmitErrorCode(result.code ?? null);
        return;
      }
      if (result.replayed) {
        setReplayNotice("Your earlier submission receipt was returned.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resetSubmissionKey = () => {
    setIdempotencyKey(
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : "9f4cbbb4-28e2-4d27-8292-d9a9c1de2a10",
    );
    setSubmitError(null);
    setSubmitErrorCode(null);
    setReplayNotice(null);
  };

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/courses" className="breadcrumb-link">
          Courses
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{course.title}</span>
      </nav>

      <div className={`hero-block hero-grid ${courseTint(cohort)}`}>
        <div className="stack-md">
        <section className="course-header" aria-labelledby="course-page-heading">
          <span className="type-band">
            <span className="type-band-tag">
              {cohort.openCourse ? "Open course" : cohort.hybrid ? "Paid course" : "Invited class"}
            </span>
          </span>

          <h1 id="course-page-heading" className="display-md">
            {course.title}
          </h1>
          <p className="lead">{course.description}</p>

          {commitment ? (
            <div className="action-row">
              <StatusChip status={commitmentStatus(commitment)} />
              {commitment.state === "ACTIVE" && commitment.withdrawnAt === null && (
                <span className="brass-seal">
                  <LockIcon width={16} height={16} />
                  <span className="money">{principal} Test USDC</span> locked
                </span>
              )}
            </div>
          ) : (
            <div className="action-row">
              <Link href={courseItem.rulesPath} className="btn btn-primary">
                {canStart || mode === "mock" ? "Join this course" : "View class terms"}
              </Link>
              <button type="button" className="btn btn-tertiary" onClick={() => setActiveTab("modules")}>
                Preview lessons for free
              </button>
            </div>
          )}

          {(commitment || completedModules.length > 0) && (
          <div className="stack-sm">
            <div className="page-header-row" style={{ alignItems: "center" }}>
              <span className="hero-meta-text">
                Lessons read: {completedModules.length} of {COURSE_MODULES.length}
                {canSubmitGraded
                  ? ` · ${commitment?.submissionStatus.attemptsUsed ?? 0} of ${cohort.maxAttempts} tries used`
                  : ""}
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
                aria-label="Lesson reading progress"
              >
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <span
                className={`progress-cap ${allModulesDone ? "progress-cap-done" : ""}`}
                title={allModulesDone ? "All lessons completed" : `Finish all ${COURSE_MODULES.length} lessons`}
              >
                {allModulesDone ? <UnlockIcon width={15} height={15} /> : <LockIcon width={15} height={15} />}
              </span>
            </div>
          </div>
          )}

          {commitment && (
            <div className="action-row">
              <Link href="/dashboard" className="btn btn-secondary">
                Open My learning
              </Link>
            </div>
          )}
        </section>
        <ul className="fact-row" aria-label="Course facts">
          <Fact tint="tint-sky" icon={<BookIcon />} label="Lessons" value={`${COURSE_MODULES.length} lessons`} />
          <Fact tint="tint-mint" icon={<ChecklistIcon />} label="Practice quiz" value="Free, unlimited" />
          <Fact tint="tint-butter" icon={<ClockIcon />} label="Time to finish" value={courseItem.durationLabel} />
          <Fact tint="tint-lilac" icon={<RouteIcon />} label="Prerequisites" value="None" />
        </ul>
        </div>

        <TermsPanel cohort={cohort} cutoffAt={commitment?.cutoffAt} />
      </div>


      <div className="workspace">
        <div className="section-rail" role="tablist" aria-label="Course sections" aria-orientation="vertical">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              role="tab"
              id={`tab-${section.id}`}
              aria-selected={activeTab === section.id}
              aria-controls={`panel-${section.id}`}
              className="rail-item"
              onClick={() => setActiveTab(section.id)}
            >
              <span className={`icon-chip icon-chip-sm ${section.tint}`} aria-hidden="true">
                {section.icon}
              </span>
              <span>
                <span className="rail-title">{section.label}</span>
                <span className="rail-state">{section.state}</span>
              </span>
            </button>
          ))}
        </div>

      <section className="panel" aria-label="Course workspace">
        {activeTab === "modules" && (
          <div
            id="panel-modules"
            role="tabpanel"
            aria-labelledby="tab-modules"
            className="stack-md"
          >
            <div>
              {COURSE_MODULES.map((mod) => {
                const done = completedModules.includes(mod.id);
                return (
                  <article key={mod.id} className="lesson-row stack-sm">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div className="stack-sm" style={{ gap: 2 }}>
                        <h2 className="panel-h3">
                          <span className="mono meta-text" style={{ marginRight: 10 }}>
                            {mod.number}
                          </span>
                          {mod.title}
                        </h2>
                        <span className="meta-text">{mod.duration}</span>
                      </div>

                      <button
                        type="button"
                        className={done ? "btn btn-secondary" : "btn btn-tertiary"}
                        aria-pressed={done}
                        onClick={() => toggleModuleComplete(mod.id)}
                      >
                        {done && <CheckCircleIcon width={16} height={16} />}
                        <span>{done ? "Done" : "Mark done"}</span>
                      </button>
                    </div>

                    <p className="prose">{mod.summary}</p>

                    <ul className="stack-sm" style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                      {mod.checkpoints.map((point) => (
                        <li key={point} className="meta-text" style={{ color: "var(--ink-2)" }}>
                          {point}
                        </li>
                      ))}
                    </ul>

                    <pre className="code-block">{mod.codeExample}</pre>
                  </article>
                );
              })}
            </div>

            <div className="action-row" style={{ paddingTop: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setActiveTab("practice")}
              >
                Try the practice quiz
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setActiveTab("submit")}
              >
                Go to submit work
              </button>
            </div>
          </div>
        )}

        {activeTab === "practice" && (
          <div
            id="panel-practice"
            role="tabpanel"
            aria-labelledby="tab-practice"
            className="stack-md"
          >
            <p className="prose">
              Practice answers stay in your browser and never use up your graded tries.
            </p>

            {PRACTICE_QUESTIONS.map((q, index) => {
              const chosen = practiceAnswers[q.questionId];
              const isCorrect = chosen === q.correctOptionId;
              return (
                <fieldset key={q.questionId} className="quiz-fieldset stack-sm">
                  <legend className="panel-h3">
                    {index + 1}. {q.prompt}
                  </legend>
                  <div className="stack-sm" style={{ marginTop: 10 }}>
                    {q.options.map((opt) => (
                      <label
                        key={opt.optionId}
                        className={`radio-option ${
                          chosen === opt.optionId ? "radio-option-selected" : ""
                        }`}
                      >
                        <input
                          type="radio"
                          name={q.questionId}
                          value={opt.optionId}
                          checked={chosen === opt.optionId}
                          onChange={() => {
                            setPracticeChecked(false);
                            setPracticeAnswers((prev) => ({
                              ...prev,
                              [q.questionId]: opt.optionId,
                            }));
                          }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>

                  {practiceChecked && (
                    <div className="stack-sm" style={{ marginTop: 8 }}>
                      <p
                        className={isCorrect ? "feedback-inline-success" : "feedback-inline-danger"}
                        style={{ margin: 0 }}
                      >
                        {isCorrect ? (
                          <CheckCircleIcon width={16} height={16} />
                        ) : (
                          <AlertIcon width={16} height={16} />
                        )}
                        <span>{isCorrect ? "Correct" : "Try again"}</span>
                      </p>
                      <p className="meta-text" style={{ margin: 0 }}>
                        {q.explanation}
                      </p>
                    </div>
                  )}
                </fieldset>
              );
            })}

            <div className="action-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setPracticeChecked(true)}
                disabled={Object.keys(practiceAnswers).length === 0}
              >
                Check answers
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setPracticeAnswers({});
                  setPracticeChecked(false);
                }}
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {activeTab === "rubric" && (
          <div
            id="panel-rubric"
            role="tabpanel"
            aria-labelledby="tab-rubric"
            className="stack-md"
          >
            <h2 className="section-h2">What you need to pass</h2>

            {quizOnly ? (
              <p className="prose">
                Answer at least {assessment.passingScore} of {assessment.totalQuestions} questions
                correctly before your deadline. Your quiz is checked automatically.
              </p>
            ) : <table className="ledger-table">
              <thead>
                <tr>
                  <th>Part</th>
                  <th>What counts as passing</th>
                </tr>
              </thead>
              <tbody>
                {RUBRIC_CRITERIA.map((item) => (
                  <tr key={item.area}>
                    <td data-label="Part">
                      <strong>{item.area}</strong>
                    </td>
                    <td data-label="What counts as passing">{item.requirement}</td>
                  </tr>
                ))}
              </tbody>
            </table>}

            <div className="action-row">
              {!commitment && (
                <Link href={courseItem.rulesPath} className="btn btn-secondary">
                  Read the terms and join
                </Link>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setActiveTab("submit")}
              >
                Go to submit work
              </button>
            </div>
          </div>
        )}

        {activeTab === "submit" && (
          <div
            id="panel-submit"
            role="tabpanel"
            aria-labelledby="tab-submit"
            className="stack-md"
          >
            {!isSignedIn ? (
              <div className="stack-md">
                <h2 className="section-h2">Sign in to submit work</h2>
                <p className="prose">
                  {quizOnly
                    ? cohort.openCourse
                      ? "Sign in with your wallet to submit the graded quiz."
                      : "Sign in with your invited wallet to submit the graded quiz."
                    : "Sign in with your invited wallet to submit the graded quiz and project link."}
                </p>
                <div className="action-row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => openModal("connect")}
                  >
                    Sign in with Phantom
                  </button>
                </div>
              </div>
            ) : isUnavailable ? (
              <div className="stack-md">
                <h2 className="section-h2">Connection issue</h2>
                <p className="prose">
                  Could not load your class status right now. Please try again.
                </p>
                <div className="action-row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={simulateRetrySync}
                  >
                    Try again
                  </button>
                </div>
              </div>
            ) : !commitment ? (
              <div className="stack-md">
                <h2 className="section-h2">Join this class first</h2>
                <p className="prose">
                  Lock your <span className="money">{principal} Test USDC</span> deposit on the
                  class rules page to unlock graded submissions.
                </p>
                <div className="action-row">
                  <Link href={courseItem.rulesPath} className="btn btn-primary">
                    See rules &amp; join
                  </Link>
                </div>
              </div>
            ) : !canSubmitGraded ? (
              <div className="stack-md">
                {lastReceipt && (
                  <div className="callout-success stack-sm" role="status">
                    <strong>Work received</strong>
                    {replayNotice && (
                      <p className="meta-text" style={{ margin: 0 }}>
                        {replayNotice}
                      </p>
                    )}
                    <dl className="kv-list">
                      <div className="kv-row">
                        <dt>Try</dt>
                        <dd>
                          {lastReceipt.attempt} of {cohort.maxAttempts}
                        </dd>
                      </div>
                      <div className="kv-row">
                        <dt>Received</dt>
                        <dd>
                          <DeadlineValue iso={lastReceipt.receivedAt} />
                        </dd>
                      </div>
                      <div className="kv-row">
                        <dt>Receipt ID</dt>
                        <dd style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span className="mono break-url">{lastReceipt.submissionId}</span>
                          <CopyButton value={lastReceipt.submissionId} label="receipt ID" />
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                <h2 className="section-h2">
                  {commitment.withdrawnAt
                    ? "Submissions are closed"
                    : commitment.state === "ACTIVE" &&
                        commitment.submissionStatus.attemptsUsed > 0 &&
                        commitment.submissionStatus.attemptsUsed < cohort.maxAttempts
                      ? "First try submitted · Waiting for review"
                      : commitment.state === "ACTIVE" &&
                          commitment.submissionStatus.attemptsUsed >= cohort.maxAttempts
                        ? "All tries submitted · Waiting for review"
                        : "Submissions are closed"}
                </h2>
                <p className="prose">
                  {commitment.withdrawnAt
                    ? "You left this class early. Any work you sent before leaving is being reviewed."
                    : commitment.state === "ACTIVE" &&
                        commitment.submissionStatus.attemptsUsed > 0 &&
                        commitment.submissionStatus.attemptsUsed < cohort.maxAttempts
                      ? "Your submission is recorded and waiting for review. If a retake is unlocked before the deadline, you can submit try 2 here."
                      : commitment.state === "ACTIVE" &&
                          commitment.submissionStatus.attemptsUsed >= cohort.maxAttempts
                        ? "You have used all available tries. A reviewer will grade your work."
                        : "The submission window for this class has closed."}
                </p>
                <div className="action-row">
                  <Link href="/dashboard" className="btn btn-primary">
                    Open My learning
                  </Link>
                </div>
              </div>
            ) : (
              <form className="stack-md" onSubmit={handleGradedSubmit} noValidate>
                <div
                  className="callout-tint"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 12,
                  }}
                >
                  <strong>
                    {commitment.submissionStatus.attemptsUsed === 0
                      ? `Try 1 of ${cohort.maxAttempts}`
                      : `Retake · Try 2 of ${cohort.maxAttempts}`}
                  </strong>
                  <span className="hero-meta-text">
                    Submit by <DeadlineValue iso={commitment.cutoffAt} showRemaining />
                  </span>
                </div>

                {GRADED_QUESTIONS.map((q, index) => (
                  <fieldset key={q.questionId} className="quiz-fieldset stack-sm">
                    <legend className="panel-h3">
                      {index + 1}. {q.prompt}
                    </legend>
                    <div className="stack-sm" style={{ marginTop: 10 }}>
                      {q.options.map((opt) => (
                        <label
                          key={opt.optionId}
                          className={`radio-option ${
                            gradedAnswers[q.questionId] === opt.optionId
                              ? "radio-option-selected"
                              : ""
                          }`}
                        >
                          <input
                            type="radio"
                            name={`graded-${q.questionId}`}
                            value={opt.optionId}
                            checked={gradedAnswers[q.questionId] === opt.optionId}
                            onChange={() =>
                              setGradedAnswers((prev) => ({
                                ...prev,
                                [q.questionId]: opt.optionId,
                              }))
                            }
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}

                {!quizOnly && <div className="field-group">
                  <label htmlFor="artifact-url" className="field-label">
                    Project link (https://)
                  </label>
                  <input
                    id="artifact-url"
                    type="url"
                    className="text-input mono"
                    placeholder="https://github.com/your-handle/solana-lookup"
                    value={artifactUrl}
                    onChange={(event) => setArtifactUrl(event.target.value)}
                  />
                  <span className="meta-text">
                    Share a public https:// link so a reviewer can verify your work.
                  </span>
                </div>}

                {submitError && (
                  <div className="callout-danger stack-sm" role="alert">
                    <strong>Could not submit</strong>
                    <p style={{ margin: 0 }}>{submitError}</p>
                    {(submitErrorCode === "IDEMPOTENCY_CONFLICT" ||
                      (mode === "mock" && submissionMockMode === "conflict")) && (
                      <div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={resetSubmissionKey}
                        >
                          Start a fresh submission
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {lastReceipt && (
                  <div className="callout-success stack-sm" role="status">
                    <strong>Work received</strong>
                    {replayNotice && (
                      <p className="meta-text" style={{ margin: 0 }}>
                        {replayNotice}
                      </p>
                    )}
                    <dl className="kv-list">
                      <div className="kv-row">
                        <dt>Try</dt>
                        <dd>
                          {lastReceipt.attempt} of {cohort.maxAttempts}
                        </dd>
                      </div>
                      <div className="kv-row">
                        <dt>Received</dt>
                        <dd>
                          <DeadlineValue iso={lastReceipt.receivedAt} />
                        </dd>
                      </div>
                      <div className="kv-row">
                        <dt>Receipt ID</dt>
                        <dd style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span className="mono break-url">{lastReceipt.submissionId}</span>
                          <CopyButton value={lastReceipt.submissionId} label="receipt ID" />
                        </dd>
                      </div>
                    </dl>
                    <div>
                      <Link href="/dashboard" className="btn btn-secondary">
                        Open My learning
                      </Link>
                    </div>
                  </div>
                )}

                <div className="action-row">
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting
                      ? "Sending..."
                      : commitment.submissionStatus.attemptsUsed === 0
                        ? "Submit work"
                        : "Submit retake"}
                  </button>
                </div>

                <details className="details-box">
                  <summary className="details-summary">Technical submission info</summary>
                  <div className="details-body stack-sm meta-text mono">
                    <span className="break-url">Idempotency-Key: {idempotencyKey}</span>
                    {mode === "mock" && <span>Simulated response: {submissionMockMode}</span>}
                  </div>
                </details>
              </form>
            )}
          </div>
        )}
      </section>
      </div>
    </>
  );
}

function Fact({ tint, icon, label, value }: { tint: string; icon: ReactNode; label: string; value: string }) {
  return (
    <li className="fact">
      <span className={`icon-chip ${tint}`} aria-hidden="true">
        {icon}
      </span>
      <span>
        <span className="fact-label">{label}</span>
        <span className="fact-value">{value}</span>
      </span>
    </li>
  );
}
