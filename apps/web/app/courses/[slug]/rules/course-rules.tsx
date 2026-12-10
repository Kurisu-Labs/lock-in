"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  formatDurationFriendly,
  formatSlashPercent,
  formatUsdcAmount,
  formatUtcDayAndTime,
  shortenSolanaAddress,
} from "../../../../lib/format";
import { type CourseCatalogItem, getEnrollmentWindow } from "../../../../lib/policy";
import { CoursePolicyStatus } from "../../../_components/course-policy-status";
import { ArrowLeftIcon, CheckIcon, LockIcon } from "../../../_components/icons";
import { useMockApp } from "../../../_components/mock-provider";
import { Modal } from "../../../_components/modal";
import { TermsPanel } from "../../../_components/terms-panel";
import { CopyButton, CourseSubmissionDeadline, DeadlineValue } from "../../../_components/ui-primitives";

type JoinStep = "terms" | "lock" | "done";

function stepFromSearch(search: string): JoinStep {
  return new URLSearchParams(search).get("step") === "lock" ? "lock" : "terms";
}

export function CourseRules({ courseItem }: { courseItem: CourseCatalogItem }) {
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
    simulateLock,
    simulateRetrySync,
  } = useMockApp();

  const [ackTestMode, setAckTestMode] = useState(false);
  const [ackTerms, setAckTerms] = useState(false);
  const [ackPublic, setAckPublic] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [requestedStep, setRequestedStep] = useState<JoinStep>("terms");

  // Join steps live in the URL (?step=) so refresh and the browser Back button keep the place.
  useEffect(() => {
    const read = () => setRequestedStep(stepFromSearch(window.location.search));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const goTo = (next: JoinStep) => {
    const url = new URL(window.location.href);
    url.searchParams.set("step", next);
    window.history.pushState(null, "", url);
    setRequestedStep(next);
    window.requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };

  const course = mode === "live" ? liveCourse : courseItem.course;
  if (!course) return <CoursePolicyStatus title={`Rules & deposit for ${courseItem.course.title}`} />;
  const { cohort } = course;
  const principal = formatUsdcAmount(cohort.openingPreview.principal, cohort.decimals);
  const hybrid = cohort.hybrid;
  const openCourse = cohort.openCourse;
  const fixedBonus = openCourse ? formatUsdcAmount(openCourse.bonus, cohort.decimals) : null;
  const checkoutTotal = formatUsdcAmount(
    (BigInt(cohort.openingPreview.principal) + BigInt(hybrid?.price ?? "0")).toString(),
    cohort.decimals,
  );
  const passRefund = formatUsdcAmount(cohort.openingPreview.passRefund, cohort.decimals);
  const failRefund = formatUsdcAmount(cohort.openingPreview.failRefund, cohort.decimals);
  const failSlash = formatUsdcAmount(cohort.openingPreview.failSlash, cohort.decimals);
  const showPooledBonus = cohort.bonusPool && cohort.bonusPool.bonusCapBps > 0;

  const isSignedIn = scenario.status !== 401;
  const isUnavailable = scenario.status === 503;
  const commitment = scenario.data?.commitment ?? null;
  const enrollmentWindow = mode === "live" ? getEnrollmentWindow(cohort, Date.now()) : "open";
  const canEnroll = Boolean(scenario.data?.canEnroll) && !enrollmentPaused && enrollmentWindow === "open";
  const allChecked = ackTestMode && ackTerms && ackPublic;
  const step: JoinStep = commitment ? "done" : requestedStep;

  const steps: { id: JoinStep; title: string; note: string }[] = [
    { id: "terms", title: "Read the terms", note: "Money, dates, and fairness rules" },
    { id: "lock", title: "Lock deposit", note: `${checkoutTotal} Test USDC from your wallet` },
    { id: "done", title: "Locked", note: commitment ? "You are in" : "Your course starts" },
  ];
  const currentIndex = steps.findIndex((item) => item.id === step);

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/courses" className="breadcrumb-link">
          Courses
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={courseItem.coursePath} className="breadcrumb-link">
          {course.title}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Join</span>
      </nav>

      <section className="panel panel-hero panel-hero-compact stack-md" aria-labelledby="rules-heading">
        <h1 id="rules-heading" className="display-md">
          Join {course.title}
        </h1>
        <p className="lead">
          {cohort.selfPaced
            ? "Your timer starts when you confirm the deposit."
            : "The rules stay fixed once you join."}
        </p>
        <ol className="stepper" aria-label="Join steps">
          {steps.map((item, index) => {
            const state =
              index < currentIndex ? "done" : index === currentIndex ? "current" : "upcoming";
            return (
              <li
                key={item.id}
                className="step"
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
              >
                <span className="step-mark" aria-hidden="true">
                  {state === "done" ? <CheckIcon width={16} height={16} /> : index + 1}
                </span>
                <span className="step-text">
                  <span className="step-title">
                    {item.title}
                    <span className="sr-only">
                      {state === "done" ? " (done)" : state === "current" ? " (current step)" : ""}
                    </span>
                  </span>
                  <span className="step-note">{item.note}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {step === "terms" && (
        <section className="panel stack-lg" aria-label="Class rules and terms">
          <div className="stack-md">
            <h2 className="section-h2">Deposit &amp; refund outcomes</h2>

          <table className="ledger-table">
            <thead>
              <tr>
                <th>Result</th>
                <th>Refunded</th>
                <th>Deducted</th>
                <th>When this happens</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="Result">
                  <strong>Pass</strong>
                </td>
                <td data-label="Refunded" className="money">
                  {passRefund} Test USDC
                </td>
                <td data-label="Deducted" className="money">
                  0.00
                </td>
                <td data-label="When this happens">
                  Your work passes before the deadline, or wins on appeal.
                </td>
              </tr>
              <tr>
                <td data-label="Result">
                  <strong>Did not pass</strong>
                </td>
                <td data-label="Refunded" className="money">
                  {failRefund} Test USDC
                </td>
                <td data-label="Deducted" className="money">
                  {failSlash} ({formatSlashPercent(cohort.slashBps)})
                </td>
                <td data-label="When this happens">
                  The result stays a fail after the appeal window, or a reviewer confirms it on appeal.
                </td>
              </tr>
              <tr>
                <td data-label="Result">
                  <strong>Cancelled</strong>
                </td>
                <td data-label="Refunded" className="money">
                  {passRefund} Test USDC
                </td>
                <td data-label="Deducted" className="money">
                  0.00
                </td>
                <td data-label="When this happens">
                  Review takes longer than allowed, or organizers cancel the class.
                </td>
              </tr>
            </tbody>
          </table>

          {openCourse ? (
            <p className="meta-text" style={{ margin: 0 }}>
              When you start, the pool reserves <strong className="money">{fixedBonus} Test USDC</strong> for you.
              If you pass, you receive it with your deposit refund. Deductions from final failures go into the same pool.
            </p>
          ) : showPooledBonus && cohort.bonusPool ? (
            <p className="meta-text" style={{ margin: 0 }}>
              If you pass, you may also get a share of the deposits deducted from learners who fail.
              Your bonus is capped at{" "}
              <span className="money">
                {formatUsdcAmount(
                  ((BigInt(cohort.openingPreview.principal) * BigInt(cohort.bonusPool.bonusCapBps)) / BigInt(10_000)).toString(),
                  cohort.decimals,
                )} Test USDC
              </span>.
              Bonuses open after sign-ups close and every result settles. The claim window lasts{" "}
              {formatDurationFriendly(cohort.bonusPool.claimDurationSeconds)}.
              {cohort.bonusPool.protocolFeeBps > 0 && ` The pool fee is ${formatSlashPercent(cohort.bonusPool.protocolFeeBps)}.`}
              {" "}If nobody has a deduction, there is no bonus.
            </p>
          ) : (
            <p className="meta-text" style={{ margin: 0 }}>
              {hybrid
                ? "This class has no pooled bonus. After a final outcome, you can settle your stake and course payment from My learning."
                : cohort.bonusPool
                  ? "This class has no pooled bonus. You can claim your refund from My learning after a final outcome."
                  : "No platform fee and no pooled bonus. Refunds are sent automatically, and you can also claim manually anytime."}
            </p>
          )}
        </div>

        <hr className="section-rule" />

        <div className="stack-md">
          <h2 className="section-h2">Schedule &amp; fairness windows</h2>
          <dl className="kv-list">
            {!openCourse && (
              <>
                <div className="kv-row">
                  <dt>Sign-ups open</dt>
                  <dd><DeadlineValue iso={cohort.enrollmentOpensAt} /></dd>
                </div>
                <div className="kv-row">
                  <dt>Sign-ups close</dt>
                  <dd><DeadlineValue iso={cohort.enrollmentClosesAt} /></dd>
                </div>
              </>
            )}
            <div className="kv-row">
              <dt>Submit by</dt>
              <dd>
                <CourseSubmissionDeadline cohort={cohort} cutoffAt={commitment?.cutoffAt} />
              </dd>
            </div>
            {cohort.selfPaced && (
              <div className="kv-row">
                <dt>Extension</dt>
                <dd>
                  Add {formatDurationFriendly(cohort.selfPaced.extensionSeconds)} once before your cutoff.
                </dd>
              </div>
            )}
            <div className="kv-row">
              <dt>Tries allowed</dt>
              <dd>{cohort.maxAttempts} tries (1 free retake before the deadline)</dd>
            </div>
            <div className="kv-row">
              <dt>Review turnaround</dt>
              <dd>
                Within {formatDurationFriendly(cohort.reviewSeconds)} (late review gives a full
                refund)
              </dd>
            </div>
            <div className="kv-row">
              <dt>Appeal window</dt>
              <dd>
                {formatDurationFriendly(cohort.appealSeconds)} to appeal ·{" "}
                {formatDurationFriendly(cohort.appealReviewSeconds)} for a second reviewer
              </dd>
            </div>
          </dl>
        </div>

        <hr className="section-rule" />

        {hybrid && (
          <div className="stack-md">
            <h2 className="section-h2">Course payment &amp; cashback</h2>
            <dl className="kv-list">
              <div className="kv-row">
                <dt>Course price</dt>
                <dd className="money">{formatUsdcAmount(hybrid.price, cohort.decimals)} Test USDC</dd>
              </div>
              <div className="kv-row">
                <dt>Cashback for passing</dt>
                <dd className="money">{formatUsdcAmount(hybrid.cashback, cohort.decimals)} Test USDC</dd>
              </div>
            </dl>
            <p className="prose">
              The creator receives the course price after a final pass or fail. If the commitment is
              cancelled, the course price returns to your wallet. The sponsor pays cashback only
              after a final pass.
            </p>
          </div>
        )}

        <div className="stack-md">
          <h2 className="section-h2">Leaving early, AI tools &amp; privacy</h2>
          <p className="prose">
            If you leave this class early, new submissions close right away and work already sent is
            still checked. Failing after leaving carries the same{" "}
            <span className="money">{formatSlashPercent(cohort.slashBps)}</span> deduction.
          </p>
          <p className="prose">
            You may use AI tools while preparing your project, as long as your submission meets the
            passing guide. Quiz answers, feedback, and project links stay private, while deposit and
            refund transfers are recorded on a public ledger.
          </p>

          <details className="details-box">
            <summary className="details-summary">Technical &amp; contract details</summary>
            <div className="details-body">
              <dl className="kv-list">
                <div className="kv-row">
                  <dt>Passing guide version</dt>
                  <dd className="mono">{course.rubricVersion}</dd>
                </div>
                {!openCourse && (
                  <div className="kv-row">
                    <dt>{cohort.selfPaced ? "Latest possible cutoff in UTC" : "Deadline in UTC"}</dt>
                    <dd className="mono">{formatUtcDayAndTime(cohort.courseDeadlineAt)}</dd>
                  </div>
                )}
                {[
                  {
                    label: cohort.bonusPool ? "Bonus pool PDA" : "Forfeited funds destination",
                    value: cohort.bonusPool
                      ? cohort.bonusPool.poolAddress
                      : cohort.slashDestination,
                  },
                  ...(cohort.bonusPool
                    ? [
                        { label: "Bonus vault ATA", value: cohort.bonusPool.vaultAddress },
                        { label: "Cohort reserve", value: cohort.bonusPool.reserveDestination },
                      ]
                    : []),
                  { label: "Program ID", value: cohort.programId },
                  { label: "Class policy ID", value: cohort.cohortAddress },
                  { label: "Test USDC mint", value: cohort.testMint },
                ].map((item) => (
                  <div key={item.label} className="kv-row">
                    <dt>{item.label}</dt>
                    <dd style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span className="money" title={item.value}>
                        {shortenSolanaAddress(item.value, 6, 6)}
                      </span>
                      <CopyButton value={item.value} label={item.label} />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </details>
        </div>

          <div className="action-row" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
            <button type="button" className="btn btn-primary" onClick={() => goTo("lock")}>
              Continue to deposit
            </button>
            <Link href={`${courseItem.coursePath}?section=lessons`} className="btn btn-tertiary">
              Preview lessons first
            </Link>
          </div>
        </section>
      )}

      {step !== "terms" && (
        <div className="split-8-4">
          <section className="panel stack-md" aria-labelledby="lock-action-heading">
            <h2 id="lock-action-heading" className="section-h2">
              {commitment ? "Your deposit is locked" : "Lock your deposit"}
            </h2>


        {isLoading ? (
          <div className="stack-sm" aria-live="polite">
            <div className="skeleton-line" style={{ width: "65%" }} />
            <div className="skeleton-line" style={{ width: "100%" }} />
            <span className="meta-text">Checking course status…</span>
          </div>
        ) : isUnavailable ? (
          <div className="stack-md">
            <p className="prose">Could not check your status right now. Please try again.</p>
            <button type="button" className="btn btn-primary" onClick={simulateRetrySync}>
              Try again
            </button>
          </div>
        ) : commitment ? (
          <div className="stack-md">
            {lockedJustNow && (
              <div className="brass-seal brass-seal-pop" role="status">
                <LockIcon width={18} height={18} />
                <span className="money">{principal} Test USDC locked</span>
              </div>
            )}
            <p className="prose">
              Your deadline and deposit status live in My learning. Start with the first lesson.
            </p>
            <div className="action-row">
              <Link href={`${courseItem.coursePath}?section=lessons`} className="btn btn-primary">
                Start lesson 1
              </Link>
              <Link href="/dashboard" className="btn btn-secondary">
                Open My learning
              </Link>
            </div>
          </div>
        ) : enrollmentWindow !== "open" || enrollmentPaused ? (
          <div className="stack-md">
            <p className="prose">
              {enrollmentWindow === "closed" ? "Enrollment for this class has closed."
                : enrollmentWindow === "upcoming" ? "Enrollment for this class has not opened yet."
                : "New sign-ups are paused."} You can still preview the lessons and practice quiz.
            </p>
            <Link href={courseItem.coursePath} className="btn btn-secondary">
              Preview lessons
            </Link>
          </div>
        ) : openCourse?.canReserveBonus === false ? (
          <div className="stack-md">
            <p className="prose">New deposits are paused until the bonus pool has more funds.</p>
            <button type="button" className="btn btn-secondary" onClick={simulateRetrySync}>Refresh status</button>
            <Link href={courseItem.coursePath} className="btn btn-tertiary">Preview lessons</Link>
          </div>
        ) : !isSignedIn ? (
          <div className="stack-md">
            <p className="prose">{openCourse ? "Sign in with your wallet to start the course." : "Sign in with the wallet you registered for this class."}</p>
            <button type="button" className="btn btn-primary" onClick={() => openModal("connect")}>
              Sign in with Phantom
            </button>
          </div>
        ) : !canEnroll ? (
          <div className="stack-md">
            <p className="prose">
              This wallet cannot join the class. Check that you signed in with the wallet you registered.
            </p>
            <Link href={courseItem.coursePath} className="btn btn-primary">
              Preview lessons
            </Link>
          </div>
        ) : (
          <div className="stack-md">
            <p className="meta-text" style={{ margin: 0 }}>
              {openCourse
                ? "Confirm the terms below to lock your deposit and start your timer."
                : hybrid
                ? "Your account is invited. Confirm the three points below to continue to checkout."
                : "Your account is invited. Confirm the three points below to lock your deposit."}
            </p>

            <div className="stack-sm">
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={ackTestMode}
                  onChange={(event) => setAckTestMode(event.target.checked)}
                />
                <span>I understand this pilot uses Test USDC with no real money.</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={ackTerms}
                  onChange={(event) => setAckTerms(event.target.checked)}
                />
                <span>
                  I understand the deadline and the {formatDurationFriendly(cohort.appealSeconds)} appeal window.
                  {cohort.slashBps > 0 && <> If I do not pass, I understand that <span className="money">{formatSlashPercent(cohort.slashBps)}</span> of my deposit is deducted.</>}
                  {hybrid && " I also understand when the course price and cashback are paid."}
                </span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={ackPublic}
                  onChange={(event) => setAckPublic(event.target.checked)}
                />
                <span>I understand deposit and refund records are visible on a public ledger.</span>
              </label>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!allChecked || isBusy}
              onClick={() => setConfirmOpen(true)}
            >
              {hybrid ? "Review" : "Lock"} {checkoutTotal} Test USDC
            </button>

            <Link href={courseItem.coursePath} className="btn btn-tertiary">
              Try the practice quiz first
            </Link>
          </div>
        )}

            {!commitment && (
              <div className="action-row" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
                <button type="button" className="btn btn-tertiary" onClick={() => goTo("terms")}>
                  <ArrowLeftIcon width={16} height={16} />
                  Back to the terms
                </button>
              </div>
            )}
          </section>

          <TermsPanel cohort={cohort} cutoffAt={commitment?.cutoffAt} title={commitment ? "Terms you agreed to" : "Terms you are agreeing to"} />
        </div>
      )}

      <Modal
        open={confirmOpen && canEnroll}
        title={`Confirm ${checkoutTotal} Test USDC ${hybrid ? "checkout" : "deposit"}`}
        onClose={() => setConfirmOpen(false)}
      >
        <div className="stack-md">
          <dl className="kv-list">
            <div className="kv-row">
              <dt>Class</dt>
              <dd>{course.title}</dd>
            </div>
            <div className="kv-row">
              <dt>Your deposit</dt>
              <dd className="money">{principal} Test USDC</dd>
            </div>
            {hybrid && (
              <>
                <div className="kv-row">
                  <dt>Course price held</dt>
                  <dd className="money">{formatUsdcAmount(hybrid.price, cohort.decimals)} Test USDC</dd>
                </div>
                <div className="kv-row">
                  <dt>Cashback for passing</dt>
                  <dd className="money">{formatUsdcAmount(hybrid.cashback, cohort.decimals)} Test USDC</dd>
                </div>
              </>
            )}
            <div className="kv-row">
              <dt>If you pass</dt>
              <dd className="money">{passRefund} refunded{fixedBonus && ` + ${fixedBonus} Test USDC bonus`}</dd>
            </div>
            <div className="kv-row">
              <dt>If you do not pass</dt>
              <dd>
                <span className="money">{failRefund} refunded</span>{" "}
                <span className="meta-text" aria-hidden="true">
                  ·
                </span>{" "}
                <span className="money">{failSlash} forfeited</span>
              </dd>
            </div>
            <div className="kv-row">
              <dt>Submit by</dt>
              <dd>
                <CourseSubmissionDeadline cohort={cohort} />
              </dd>
            </div>
          </dl>
          <p className="meta-text" style={{ margin: 0 }}>
            Your spot activates as soon as your wallet confirmation completes.
          </p>
          {actionError && (
            <div className="callout-danger" role="alert">
              <p style={{ margin: 0 }}>{actionError}</p>
            </div>
          )}
          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={isBusy}
              onClick={() => {
                simulateLock(() => setConfirmOpen(false));
              }}
            >
              {isBusy
                ? (txPhase ?? "Confirming...")
                : hybrid ? "Confirm stake and course payment" : "Confirm & lock deposit"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
