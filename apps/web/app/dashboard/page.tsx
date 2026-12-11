"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { canFinalizeBonusPoolNow } from "../../lib/bonus-pool";
import {
  formatDurationFriendly,
  formatUsdcAmount,
  shortenSolanaAddress,
} from "../../lib/format";
import {
  PUBLISHED_COURSES,
  SIM_REFERENCE_NOW,
  canClaimLateReviewRefund,
  getEnrolledCourses,
  isFinalOrSettled,
} from "../../lib/policy";
import { StatusChip, commitmentStatus } from "../_components/commitment-status";
import { CommitmentTimeline } from "../_components/commitment-timeline";
import { CoursePolicyStatus } from "../_components/course-policy-status";
import { InfoTip } from "../_components/info-tip";
import {
  CalendarIcon,
  CoinsIcon,
  LockIcon,
  RefreshIcon,
  RouteIcon,
  SummitIcon,
  UnlockIcon,
} from "../_components/icons";
import { CHALLENGE_URL } from "../../lib/reputation-challenge";
import { LEARNING_PATH_TITLE, LEARNING_PATH_URL } from "../../lib/learning-path";
import { useMockApp } from "../_components/mock-provider";
import { CopyButton, CourseSubmissionDeadline, DeadlineValue } from "../_components/ui-primitives";

function finalHeading(outcome: "PASS" | "FAIL" | "CANCELLED", fullRefund: boolean): string {
  if (outcome === "PASS") return "You passed · Refund ready";
  if (outcome === "FAIL") {
    return fullRefund ? "Did not pass · Full refund ready" : "Did not pass · Partial refund ready";
  }
  return "Class cancelled · Full refund ready";
}

export default function DashboardPage() {
  const {
    mode,
    course: liveCourse,
    scenario,
    isLoading,
    isBusy,
    lockedJustNow,
    enrollmentPaused,
    actionError,
    txPhase,
    openModal,
    clearActionError,
    extendSelfPacedDeadline,
    simulateFinalizeUnappealed,
    simulateClaimSettlement,
    settleHybridPayment,
    settleFixedReward,
    simulateFinalizeBonusPool,
    simulateClaimBonus,
    simulateTimeoutRefund,
    simulateRetrySync,
  } = useMockApp();

  const updatesLiveClock = mode === "live" && Boolean(scenario.data?.commitment);
  const [nowMs, setNowMs] = useState<number | null>(() =>
    mode === "mock" ? new Date(SIM_REFERENCE_NOW).getTime() : null,
  );

  useEffect(() => {
    setNowMs(mode === "mock" ? new Date(SIM_REFERENCE_NOW).getTime() : Date.now());
    if (updatesLiveClock) {
      const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
      return () => window.clearInterval(timer);
    }
  }, [mode, updatesLiveClock]);
  if (!liveCourse) return <CoursePolicyStatus title="My learning" />;
  const defaultCourseItem =
    mode === "live"
      ? { ...PUBLISHED_COURSES[0], course: liveCourse }
      : PUBLISHED_COURSES[0];
  const defaultCohort = defaultCourseItem.course.cohort;
  const defaultPrincipal = formatUsdcAmount(
    defaultCohort.openingPreview.principal,
    defaultCohort.decimals,
  );

  const isSignedIn = scenario.status !== 401;
  const isUnavailable = scenario.status === 503;
  const enrolledCourses = getEnrolledCourses(scenario).map((entry) =>
    mode === "live"
      ? { ...entry, courseItem: { ...entry.courseItem, course: liveCourse } }
      : entry,
  );
  const canEnroll = Boolean(scenario.data?.canEnroll) && !enrollmentPaused;

  const heroSubtitle = !isSignedIn
    ? "Sign in to see your courses and deposits."
    : enrolledCourses.length > 0
      ? "Your deadlines, reviews, and refunds."
      : "Join a course to start tracking it here.";

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-sm"
        aria-labelledby="dash-page-heading"
      >

        <div className="page-header-row" style={{ padding: 0 }}>
          <h1 id="dash-page-heading" className="display-md">
            My learning
          </h1>
          {isSignedIn && enrolledCourses.length > 0 && (
            <Link href="/courses" className="btn btn-tertiary">
              Browse courses
            </Link>
          )}
        </div>
        <p className="prose">{heroSubtitle}</p>
      </section>

      {isLoading ? (
        <section className="panel stack-md" aria-live="polite">
          <div className="stack-sm">
            <div className="skeleton-line" style={{ width: "40%" }} />
            <div className="skeleton-line" style={{ width: "85%" }} />
            <span className="meta-text">Loading your progress...</span>
          </div>
        </section>
      ) : !isSignedIn ? (
        <section className="panel stack-md" aria-labelledby="dash-signin-heading">
          <h2 id="dash-signin-heading" className="section-h2">
            Sign in to view your progress
          </h2>
          <p className="prose">
            See your active classes, check submission deadlines, or claim your refund.
          </p>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openModal("connect")}
            >
              Sign in with Phantom
            </button>
            <Link href="/courses" className="btn btn-tertiary">
              Browse courses
            </Link>
          </div>
        </section>
      ) : isUnavailable ? (
        <section className="panel stack-md" aria-labelledby="dash-error-heading" role="alert">
          <h2 id="dash-error-heading" className="section-h2">
            Could not load your status right now
          </h2>
          <p className="prose">
            Your deposits and progress are safe. Try refreshing in a moment.
          </p>
          <div className="action-row">
            <button type="button" className="btn btn-primary" onClick={simulateRetrySync}>
              <RefreshIcon width={16} height={16} />
              <span>Try again</span>
            </button>
            <Link href="/courses" className="btn btn-secondary">
              Browse courses
            </Link>
          </div>
        </section>
      ) : enrolledCourses.length === 0 ? (
        <div className="split-8-4">
          <section className="panel stack-md" aria-labelledby="dash-empty-heading">
            <h2 id="dash-empty-heading" className="section-h2">
              {enrollmentPaused
                ? "Sign-ups are temporarily paused"
                : canEnroll
                  ? defaultCohort.openCourse ? "Ready to start" : "You're invited to join"
                  : "No active classes yet"}
            </h2>
            <p className="prose">
              {enrollmentPaused
                ? "New sign-ups are paused for now. You can still browse courses and try the practice quizzes."
                : canEnroll
                  ? `Review the rules and lock your ${defaultPrincipal} Test USDC deposit to start ${defaultCourseItem.course.title}.`
                  : defaultCohort.openCourse
                    ? "You can preview the lessons while the bonus pool is being funded."
                    : "This pilot class is invite-only and your account is not on the list yet. You can still browse courses and try the practice quizzes."}
            </p>
            <div className="action-row">
              {canEnroll ? (
                <Link href={defaultCourseItem.rulesPath} className="btn btn-primary">
                  Join {defaultCourseItem.course.title}
                </Link>
              ) : (
                <Link href="/courses" className="btn btn-primary">
                  Browse courses
                </Link>
              )}
              {canEnroll ? (
                <Link href="/courses" className="btn btn-tertiary">
                  Browse all courses
                </Link>
              ) : (
                <Link href={defaultCourseItem.rulesPath} className="btn btn-tertiary">
                  Read class rules
                </Link>
              )}
            </div>
          </section>

          <aside className="panel stack-md" aria-label="Open class summary">
            <h2 className="panel-h3">Open now: {defaultCourseItem.course.title}</h2>
            <dl className="kv-list">
              <div className="kv-row">
                <dt>Deposit</dt>
                <dd className="money">{defaultPrincipal} Test USDC</dd>
              </div>
              {defaultCohort.openCourse ? (
                <div className="kv-row">
                  <dt>Bonus for passing</dt>
                  <dd className="money">{formatUsdcAmount(defaultCohort.openCourse.bonus, defaultCohort.decimals)} Test USDC</dd>
                </div>
              ) : (
                <div className="kv-row">
                  <dt>Sign-ups close</dt>
                  <dd><DeadlineValue iso={defaultCohort.enrollmentClosesAt} /></dd>
                </div>
              )}
              <div className="kv-row">
                <dt>Submit by</dt>
                <dd>
                  <CourseSubmissionDeadline cohort={defaultCohort} />
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      ) : (
        <div className="stack-md">
          {actionError && (
            <div className="callout-danger" role="alert">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <p style={{ margin: 0 }}>{actionError}</p>
                <button type="button" className="btn btn-secondary" onClick={clearActionError}>
                  Dismiss
                </button>
              </div>
            </div>
          )}
          {enrolledCourses.map(({ courseItem, commitment }) => {
            const { course } = courseItem;
            const { cohort } = course;
            const principal = formatUsdcAmount(cohort.openingPreview.principal, cohort.decimals);
            const passRefund = formatUsdcAmount(cohort.openingPreview.passRefund, cohort.decimals);
            const failRefund = formatUsdcAmount(cohort.openingPreview.failRefund, cohort.decimals);
            const failSlash = formatUsdcAmount(cohort.openingPreview.failSlash, cohort.decimals);

            const finalized = isFinalOrSettled(commitment) ? commitment : null;
            const isSettledPass = finalized?.state === "SETTLED" && finalized.outcome === "PASS";
            const isSettledFail = finalized?.state === "SETTLED" && finalized.outcome === "FAIL";
            const isWithdrawnActive =
              commitment.state === "ACTIVE" && commitment.withdrawnAt !== null;
            const cutoffMs = new Date(commitment.cutoffAt).getTime();
            const hoursUntilCutoff =
              nowMs !== null ? (cutoffMs - nowMs) / (1000 * 60 * 60) : null;
            const canExtendSelfPaced =
              commitment.extension?.canExtend && (nowMs === null || nowMs < cutoffMs);
            const showDeadlineReminder =
              commitment.state === "ACTIVE" &&
              !isWithdrawnActive &&
              hoursUntilCutoff !== null &&
              hoursUntilCutoff > 0 &&
              hoursUntilCutoff <= 72;
            const canFinalizeUnappealed =
              commitment.appealClosesAt !== null &&
              nowMs !== null &&
              nowMs >= new Date(commitment.appealClosesAt).getTime();
            const canClaimTimeoutRefund = canClaimLateReviewRefund(commitment, nowMs);
            const isSelfPacedReviewOverdue = Boolean(cohort.selfPaced) && canClaimTimeoutRefund;
            const canShowRecovery = mode === "mock" || canClaimTimeoutRefund;
            const canFinalizePool = canFinalizeBonusPoolNow({
              enrollmentClosesAt: cohort.enrollmentClosesAt,
              bonusPool: cohort.bonusPool,
              nowMs,
            });
            const headingId = `class-heading-${courseItem.slug}`;
            const ledgerId = `ledger-heading-${courseItem.slug}`;

            return (
              <div key={commitment.address} className="split-8-4">
                <section className="panel commitment-card" aria-labelledby={headingId}>
                  <div className="commitment-head">
                    <span className="section-kicker">
                      <Link href={courseItem.coursePath} className="catalog-title-link">
                        {course.title}
                      </Link>
                    </span>
                    <StatusChip status={commitmentStatus(commitment)} />
                  </div>
                  <CommitmentTimeline commitment={commitment} />
                  <div className="stack-md">
                  {commitment.state === "ACTIVE" && !isWithdrawnActive && (
                    <>
                      <h2 id={headingId} className="page-h1">
                        {commitment.submissionStatus.attemptsUsed === 0
                          ? "Finish and submit before your deadline"
                          : commitment.submissionStatus.canSubmit
                            ? "Your retake is open"
                            : "Your work is in"}
                      </h2>

                      <div className={`brass-seal ${lockedJustNow ? "brass-seal-pop" : ""}`}>
                        <LockIcon width={18} height={18} />
                        <span className="money">{principal} Test USDC locked</span>
                      </div>

                      <p className="prose">
                        {commitment.submissionStatus.attemptsUsed === 0
                          ? `Finish the ${courseItem.lessonsCount} lessons and submit your quiz and project link before the deadline.`
                          : commitment.submissionStatus.canSubmit
                            ? "A retake is open. You can submit try 2 before the deadline."
                            : "Your work is recorded and waiting for review."}
                      </p>

                      {showDeadlineReminder && (
                        <div className="callout-tint stack-sm" role="status">
                          <span className="section-kicker">Deadline reminder</span>
                          <p style={{ margin: 0 }}>
                            {hoursUntilCutoff <= 24
                              ? "Less than 24 hours left before the submission cutoff. Submit your quiz and project link on time so your work can be reviewed."
                              : "Less than 3 days left before the submission cutoff. Submit your quiz and project link on time so your work can be reviewed."}
                          </p>
                        </div>
                      )}

                      <dl className="kv-list">
                        <div className="kv-row">
                          <dt>Tries used</dt>
                          <dd>
                            {commitment.submissionStatus.attemptsUsed} of {cohort.maxAttempts}
                          </dd>
                        </div>
                        <div className="kv-row">
                          <dt>Submit by</dt>
                          <dd>
                            <DeadlineValue iso={commitment.cutoffAt} showRemaining />
                          </dd>
                        </div>
                        {cohort.selfPaced && commitment.extension && (
                          <div className="kv-row">
                            <dt>Extension</dt>
                            <dd>
                              {commitment.extension.usedAt ? (
                                <>Used <DeadlineValue iso={commitment.extension.usedAt} /></>
                              ) : (
                                canExtendSelfPaced ? "One extension available" : "Window closed"
                              )}
                            </dd>
                          </div>
                        )}
                      </dl>

                      <div className="action-row">
                        <Link href={courseItem.coursePath} className="btn btn-primary">
                          {commitment.submissionStatus.attemptsUsed === 0
                            ? "Continue course"
                            : commitment.submissionStatus.canSubmit
                              ? "Submit retake"
                              : "Review lessons"}
                        </Link>
                        {cohort.selfPaced && canExtendSelfPaced && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={extendSelfPacedDeadline}
                            disabled={isBusy}
                          >
                            Extend by {formatDurationFriendly(cohort.selfPaced.extensionSeconds)}
                          </button>
                        )}
                        {isSelfPacedReviewOverdue && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={simulateTimeoutRefund}
                            disabled={isBusy}
                          >
                            Prepare late-review refund
                          </button>
                        )}
                      </div>

                      {!isSelfPacedReviewOverdue && (
                        <div className="danger-zone">
                          <span className="meta-text" style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                            Need to stop?
                            <InfoTip label="leaving early">
                              Leaving early closes new submissions now. Work you already sent is
                              still reviewed.
                            </InfoTip>
                          </span>
                          <button
                            type="button"
                            className="btn btn-danger-outline"
                            onClick={() => openModal("withdraw")}
                          >
                            Leave class early
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {isWithdrawnActive && (
                    <>
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <h2 id={headingId} className="page-h1">
                          You left this class early
                        </h2>
                      </div>
                      <p className="prose">
                        New submissions are closed. Any work you sent before leaving will be
                        reviewed within <strong>{formatDurationFriendly(cohort.reviewSeconds)}</strong>.
                        If the review is late, you can claim a full refund.
                      </p>
                      <dl className="kv-list">
                        <div className="kv-row">
                          <dt>Decision expected by</dt>
                          <dd><DeadlineValue iso={commitment.reviewDueAt} /></dd>
                        </div>
                      </dl>
                      <div className="action-row">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={simulateRetrySync}
                          disabled={isBusy}
                        >
                          <RefreshIcon width={16} height={16} />
                          <span>Refresh status</span>
                        </button>
                        {canShowRecovery && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={simulateTimeoutRefund}
                            disabled={isBusy}
                          >
                            Claim late-review refund
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  {commitment.state === "PROVISIONAL_FAIL" && (
                    <>
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <h2 id={headingId} className="page-h1">
                          Your work did not pass review
                        </h2>
                      </div>
                      {commitment.reason && (
                        <div className="callout-tint stack-sm">
                          <span className="section-kicker">Reviewer feedback</span>
                          <p style={{ margin: 0 }}>{commitment.reason}</p>
                        </div>
                      )}
                      <p className="prose">
                        Your full <span className="money">{principal} Test USDC</span> is still held
                        while appeals are open. Without an appeal,{" "}
                        <span className="money">{failRefund}</span> is refunded and{" "}
                        <span className="money">{failSlash}</span> is deducted.
                      </p>
                      {commitment.appealClosesAt && (
                        <dl className="kv-list">
                          <div className="kv-row">
                            <dt>Appeal by</dt>
                            <dd>
                              <DeadlineValue iso={commitment.appealClosesAt} />
                            </dd>
                          </div>
                        </dl>
                      )}
                      <div className="action-row">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => openModal("appeal")}
                        >
                          Request an appeal
                        </button>
                        {canFinalizeUnappealed && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={simulateFinalizeUnappealed}
                            disabled={isBusy}
                          >
                            {isBusy ? (txPhase ?? "Finalizing...") : "Finalize result"}
                          </button>
                        )}
                        <Link href={courseItem.coursePath} className="btn btn-secondary">
                          Check passing guide
                        </Link>
                      </div>
                    </>
                  )}

                  {commitment.state === "APPEALED" && (
                    <>
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <h2 id={headingId} className="page-h1">
                          A second reviewer is checking your work
                        </h2>
                      </div>
                      {commitment.reason && (
                        <div className="callout-tint stack-sm">
                          <span className="section-kicker">First review feedback</span>
                          <p style={{ margin: 0 }}>{commitment.reason}</p>
                        </div>
                      )}
                      <p className="prose">
                        Your full deposit stays held until the second reviewer finishes within{" "}
                        <strong>{formatDurationFriendly(cohort.appealReviewSeconds)}</strong>.
                      </p>
                      {commitment.appealReviewDueAt && (
                        <dl className="kv-list">
                          <div className="kv-row">
                            <dt>Decision expected by</dt>
                            <dd>
                              <DeadlineValue iso={commitment.appealReviewDueAt} />
                            </dd>
                          </div>
                        </dl>
                      )}
                      <div className="action-row">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={simulateRetrySync}
                          disabled={isBusy}
                        >
                          <RefreshIcon width={16} height={16} />
                          <span>Refresh status</span>
                        </button>
                        {canShowRecovery && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={simulateTimeoutRefund}
                            disabled={isBusy}
                          >
                            Claim late-review refund
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  {finalized && finalized.state === "FINAL" && (
                    <>
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <h2 id={headingId} className="page-h1">
                          {finalHeading(finalized.outcome, finalized.funds.slash === "0")}
                        </h2>
                      </div>
                      {finalized.reason && (
                        <div className="callout-tint stack-sm">
                          <span className="section-kicker">Final feedback</span>
                          <p style={{ margin: 0 }}>{finalized.reason}</p>
                        </div>
                      )}
                      <p className="prose">
                        {cohort.hybrid
                          ? "Your stake and course payment can now be settled."
                          : cohort.openCourse && finalized.outcome === "PASS"
                            ? "Your refund and reserved bonus are ready to settle together."
                          : "Refunds are sent automatically. You can also claim yours right now directly from here."}
                      </p>
                      <div className="action-row">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={simulateClaimSettlement}
                          disabled={isBusy}
                        >
                          {isBusy ? (txPhase ?? "Sending refund...")
                            : cohort.hybrid ? "Settle stake and course payment"
                            : cohort.openCourse && finalized.outcome === "PASS" ? "Claim refund and bonus"
                            : "Claim your refund"}
                        </button>
                        {finalized.outcome === "PASS" && (
                          <Link href={`/verify/${finalized.address}`} className="btn btn-secondary">
                            View pass proof
                          </Link>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={simulateRetrySync}
                          disabled={isBusy}
                        >
                          Refresh status
                        </button>
                      </div>
                    </>
                  )}

                  {finalized && finalized.state === "SETTLED" && (
                    <>
                      {isSettledPass ? (
                        <>
                          <div className="stack-sm" style={{ gap: 4 }}>
                                <h2 id={headingId} className="display-md">
                              You passed.
                            </h2>
                          </div>
                          <div className="brass-seal brass-seal-pop">
                            <UnlockIcon width={18} height={18} />
                            <span className="money">
                              {formatUsdcAmount(finalized.funds.refund, cohort.decimals)} Test USDC
                              refunded
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="stack-sm" style={{ gap: 4 }}>
                            <h2 id={headingId} className="page-h1">
                            {isSettledFail
                              ? "Class ended · Partial refund sent"
                              : "Class cancelled · Full refund sent"}
                          </h2>
                        </div>
                      )}

                      {finalized.reason && (
                        <div className="callout-tint stack-sm">
                          <span className="section-kicker">Final feedback</span>
                          <p style={{ margin: 0 }}>{finalized.reason}</p>
                        </div>
                      )}

                      <p className="prose">
                        Your deposit payout is complete. You can revisit the lessons anytime.
                      </p>

                      {finalized.bonus && (
                        <div className="callout-tint stack-sm" aria-live="polite">
                          <span className="section-kicker">Cohort bonus pool</span>
                          {finalized.bonus.claimStatus === "PENDING_POOL_FINALIZATION" && (
                            <>
                              <p style={{ margin: 0 }}>
                                <strong>
                                  {canFinalizePool
                                    ? "Bonus pool ready to finalize"
                                    : "Bonus amount pending pool snapshot"}
                                </strong>
                              </p>
                              <p className="meta-text" style={{ margin: 0 }}>
                                {canFinalizePool
                                  ? "Enrollment has closed and every commitment in this cohort is settled. Finalize the bonus pool snapshot now to unlock bonus claims."
                                  : `${finalized.bonus.requirementMessage}${
                                      cohort.bonusPool
                                        ? ` (${cohort.bonusPool.settledCount} of ${cohort.bonusPool.enrolledCount} commitments settled)`
                                        : ""
                                    }`}
                              </p>
                              {canFinalizePool && (
                                <div className="action-row">
                                  <button
                                    type="button"
                                    className="btn btn-primary"
                                    onClick={simulateFinalizeBonusPool}
                                    disabled={isBusy}
                                  >
                                    {isBusy ? (txPhase ?? "Finalizing pool...") : "Finalize bonus pool"}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={simulateRetrySync}
                                    disabled={isBusy}
                                  >
                                    Refresh status
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                          {finalized.bonus.claimStatus === "CLAIMABLE" &&
                            finalized.bonus.claimableAmount !== null && (
                              <>
                                <p style={{ margin: 0 }}>
                                  <strong className="money">
                                    {formatUsdcAmount(
                                      finalized.bonus.claimableAmount,
                                      cohort.decimals,
                                    )}{" "}
                                    Test USDC bonus ready to claim
                                  </strong>
                                </p>
                                <p className="meta-text" style={{ margin: 0 }}>
                                  {finalized.bonus.requirementMessage}
                                </p>
                                {finalized.bonus.claimDeadlineAt && (
                                  <dl className="kv-list">
                                    <div className="kv-row">
                                      <dt>Claim by</dt>
                                      <dd>
                                        <DeadlineValue
                                          iso={finalized.bonus.claimDeadlineAt}
                                          showRemaining
                                        />
                                      </dd>
                                    </div>
                                  </dl>
                                )}
                                <div className="action-row">
                                  <button
                                    type="button"
                                    className="btn btn-primary"
                                    onClick={simulateClaimBonus}
                                    disabled={isBusy}
                                  >
                                    {isBusy
                                      ? (txPhase ?? "Claiming bonus...")
                                      : `Claim ${formatUsdcAmount(
                                          finalized.bonus.claimableAmount,
                                          cohort.decimals,
                                        )} Test USDC bonus`}
                                  </button>
                                </div>
                              </>
                            )}
                          {finalized.bonus.claimStatus === "CLAIMED" &&
                            finalized.bonus.claimedAmount !== null && (
                              <>
                                <div className="brass-seal brass-seal-pop">
                                  <UnlockIcon width={18} height={18} />
                                  <span className="money">
                                    {formatUsdcAmount(
                                      finalized.bonus.claimedAmount,
                                      cohort.decimals,
                                    )}{" "}
                                    Test USDC bonus claimed
                                  </span>
                                </div>
                                <p className="meta-text" style={{ margin: 0 }}>
                                  {finalized.bonus.requirementMessage}
                                </p>
                                {finalized.bonus.claimedAt && (
                                  <dl className="kv-list">
                                    <div className="kv-row">
                                      <dt>Claimed on-chain</dt>
                                      <dd>
                                        <DeadlineValue iso={finalized.bonus.claimedAt} />
                                      </dd>
                                    </div>
                                  </dl>
                                )}
                              </>
                            )}
                          {finalized.bonus.claimStatus === "ZERO_BONUS" && (
                            <>
                              <p style={{ margin: 0 }}>
                                <strong className="money">0.00 Test USDC bonus</strong>
                              </p>
                              <p className="meta-text" style={{ margin: 0 }}>
                                {finalized.bonus.requirementMessage}
                              </p>
                            </>
                          )}
                          {finalized.bonus.claimStatus === "EXPIRED" && (
                            <>
                              <p style={{ margin: 0 }}>
                                <strong>Bonus claim window closed</strong>
                              </p>
                              <p className="meta-text" style={{ margin: 0 }}>
                                {finalized.bonus.requirementMessage}
                              </p>
                            </>
                          )}
                          {finalized.bonus.claimStatus === "NOT_ELIGIBLE" && (
                            <p className="meta-text" style={{ margin: 0 }}>
                              {finalized.bonus.requirementMessage}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="action-row">
                        {cohort.openCourse && commitment.fixedReward?.status === "RESERVED" && (
                          <button type="button" className="btn btn-secondary" onClick={settleFixedReward} disabled={isBusy}>
                            {isBusy ? (txPhase ?? "Settling…") : finalized.outcome === "PASS" ? "Claim bonus" : "Complete settlement"}
                          </button>
                        )}
                        {cohort.hybrid && commitment.payment?.settledAt === null && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={settleHybridPayment}
                            disabled={isBusy}
                          >
                            {isBusy ? (txPhase ?? "Settling payment…") : "Settle course payment"}
                          </button>
                        )}
                        {isSettledPass && (
                          <Link href={`/verify/${finalized.address}`} className="btn btn-primary">
                            View pass proof
                          </Link>
                        )}
                        <Link href={courseItem.coursePath} className="btn btn-secondary">
                          Revisit lessons
                        </Link>
                      </div>
                    </>
                  )}
                  </div>
                </section>

                <div className="split-side">
                <aside className="side-card" aria-labelledby={ledgerId}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <h3 id={ledgerId} className="side-card-title">
                      <span className="icon-chip icon-chip-sm tint-butter" aria-hidden="true">
                        <CoinsIcon width={16} height={16} />
                      </span>
                      Deposit summary
                    </h3>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={simulateRetrySync}
                      aria-label="Refresh status"
                      title="Refresh status"
                    >
                      <RefreshIcon width={16} height={16} />
                    </button>
                  </div>

                  <dl className="kv-list">
                    {commitment.fixedReward && (
                      <div className="kv-row">
                        <dt>Bonus for passing</dt>
                        <dd>
                          {commitment.fixedReward.status === "RELEASED" ? "No bonus"
                            : `${formatUsdcAmount(commitment.fixedReward.amount, cohort.decimals)} Test USDC · ${commitment.fixedReward.status === "PAID" ? "Paid" : "Reserved"}`}
                        </dd>
                      </div>
                    )}
                    {cohort.hybrid && (
                      <>
                        <div className="kv-row">
                          <dt>Course price</dt>
                          <dd>
                            <span className="money">{formatUsdcAmount(cohort.hybrid.price, cohort.decimals)}</span>
                            {" "}Test USDC · {commitment.payment?.settledAt
                              ? finalized?.outcome === "CANCELLED" ? "Returned" : "Paid to creator"
                              : "Held"}
                          </dd>
                        </div>
                        <div className="kv-row">
                          <dt>Sponsor cashback</dt>
                          <dd>
                            <span className="money">{formatUsdcAmount(cohort.hybrid.cashback, cohort.decimals)}</span>
                            {" "}Test USDC · {commitment.payment?.settledAt
                              ? finalized?.outcome === "PASS" ? "Paid to you" : "Returned to sponsor"
                              : "Reserved"}
                          </dd>
                        </div>
                      </>
                    )}
                    <div className="kv-row">
                      <dt>Your deposit</dt>
                      <dd className="money">
                        {finalized
                          ? formatUsdcAmount(finalized.funds.principal, cohort.decimals)
                          : principal}{" "}
                        Test USDC
                      </dd>
                    </div>
                    <div className="kv-row">
                      <dt>{finalized ? "Principal refunded" : "If you pass"}</dt>
                      <dd className="money">
                        {finalized
                          ? formatUsdcAmount(finalized.funds.refund, cohort.decimals)
                          : passRefund}{" "}
                        Test USDC
                      </dd>
                    </div>
                    <div className="kv-row">
                      <dt>{finalized ? "Deducted" : "If you do not pass"}</dt>
                      <dd className="money">
                        {finalized
                          ? formatUsdcAmount(finalized.funds.slash, cohort.decimals)
                          : failSlash}{" "}
                        Test USDC
                      </dd>
                    </div>
                    {commitment.bonus && (
                      <div className="kv-row">
                        <dt>Pool bonus</dt>
                        <dd className="money">
                          {commitment.bonus.claimStatus === "CLAIMED" &&
                          commitment.bonus.claimedAmount !== null
                            ? `${formatUsdcAmount(commitment.bonus.claimedAmount, cohort.decimals)} Test USDC claimed`
                            : commitment.bonus.claimStatus === "CLAIMABLE" &&
                                commitment.bonus.claimableAmount !== null
                              ? `${formatUsdcAmount(commitment.bonus.claimableAmount, cohort.decimals)} Test USDC ready`
                              : commitment.bonus.claimStatus === "PENDING_POOL_FINALIZATION"
                                ? "Pending snapshot"
                                : commitment.bonus.claimStatus === "EXPIRED"
                                  ? "Claim window closed"
                                  : "0.00 Test USDC"}
                        </dd>
                      </div>
                    )}
                  </dl>

                </aside>

                <aside className="side-card" aria-label="Key dates">
                  <h3 className="side-card-title">
                    <span className="icon-chip icon-chip-sm tint-sky" aria-hidden="true">
                      <CalendarIcon width={16} height={16} />
                    </span>
                    Key dates
                  </h3>
                  <dl className="kv-list">
                    <div className="kv-row">
                      <dt>Joined</dt>
                      <dd>
                        <DeadlineValue iso={commitment.lockedAt} />
                      </dd>
                    </div>
                    <div className="kv-row">
                      <dt>Submit by</dt>
                      <dd>
                        <DeadlineValue iso={commitment.cutoffAt} showRemaining />
                      </dd>
                    </div>
                    {commitment.withdrawnAt && (
                      <div className="kv-row">
                        <dt>Left early</dt>
                        <dd>
                          <DeadlineValue iso={commitment.withdrawnAt} />
                        </dd>
                      </div>
                    )}
                    <div className="kv-row">
                      <dt>Review due</dt>
                      <dd>
                        <DeadlineValue iso={commitment.reviewDueAt} />
                      </dd>
                    </div>
                    {commitment.appealClosesAt && (
                      <div className="kv-row">
                        <dt>Appeal by</dt>
                        <dd>
                          <DeadlineValue iso={commitment.appealClosesAt} />
                        </dd>
                      </div>
                    )}
                    {commitment.appealReviewDueAt && (
                      <div className="kv-row">
                        <dt>Appeal decision by</dt>
                        <dd>
                          <DeadlineValue iso={commitment.appealReviewDueAt} />
                        </dd>
                      </div>
                    )}
                    {commitment.finalizedAt && (
                      <div className="kv-row">
                        <dt>Finalized</dt>
                        <dd>
                          <DeadlineValue iso={commitment.finalizedAt} />
                        </dd>
                      </div>
                    )}
                    {commitment.settledAt && (
                      <div className="kv-row">
                        <dt>Settled</dt>
                        <dd>
                          <DeadlineValue iso={commitment.settledAt} />
                        </dd>
                      </div>
                    )}
                  </dl>

                  <details className="details-box">
                    <summary className="details-summary">Technical details</summary>
                    <div className="details-body">
                      <dl className="kv-list">
                        <div className="kv-row">
                          <dt>Commitment ID</dt>
                          <dd style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <span className="money" title={commitment.address}>
                              {shortenSolanaAddress(commitment.address)}
                            </span>
                            <CopyButton value={commitment.address} label="commitment ID" />
                          </dd>
                        </div>
                        {cohort.bonusPool && (
                          <div className="kv-row">
                            <dt>Bonus pool ID</dt>
                            <dd style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <span className="money" title={cohort.bonusPool.poolAddress}>
                                {shortenSolanaAddress(cohort.bonusPool.poolAddress)}
                              </span>
                              <CopyButton
                                value={cohort.bonusPool.poolAddress}
                                label="bonus pool ID"
                              />
                            </dd>
                          </div>
                        )}
                        {commitment.bonus?.claimStatus === "CLAIMED" &&
                          commitment.bonus.claimAddress && (
                            <div className="kv-row">
                              <dt>Bonus claim ID</dt>
                              <dd style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                <span className="money" title={commitment.bonus.claimAddress}>
                                  {shortenSolanaAddress(commitment.bonus.claimAddress)}
                                </span>
                                <CopyButton
                                  value={commitment.bonus.claimAddress}
                                  label="bonus claim ID"
                                />
                              </dd>
                            </div>
                          )}
                      </dl>
                    </div>
                  </details>
                </aside>
                </div>
              </div>
            );
          })}

          <section className="stack-md" aria-labelledby="up-next-heading" style={{ paddingTop: 16 }}>
            <h2 id="up-next-heading" className="section-h2">
              Up next
            </h2>
            <div className="up-next-grid">
              <article className="card card-link side-card">
                <span className="side-card-title">
                  <span className="icon-chip tint-lilac" aria-hidden="true">
                    <RouteIcon width={18} height={18} />
                  </span>
                  <Link href={LEARNING_PATH_URL} className="stretched-link">
                    {LEARNING_PATH_TITLE} path
                  </Link>
                </span>
                <span className="meta-text">Next: Solana Transaction Lab</span>
              </article>
              <article className="card card-link side-card">
                <span className="side-card-title">
                  <span className="icon-chip tint-apricot" aria-hidden="true">
                    <SummitIcon width={18} height={18} />
                  </span>
                  <Link href={CHALLENGE_URL} className="stretched-link">
                    Challenges
                  </Link>
                </span>
                <span className="meta-text">Unlocks with verified passes</span>
              </article>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
