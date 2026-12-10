"use client";

import Link from "next/link";
import { formatDurationFriendly, formatUsdcAmount } from "../../lib/format";
import {
  COURSE_2_PUBLIC_SUMMARY,
  LEARNING_PATH_DESCRIPTION,
  LEARNING_PATH_TITLE,
  LEARNING_PATH_URL,
  isCourse2Accessible,
} from "../../lib/learning-path";
import { DEFAULT_COURSE_SLUG, PUBLISHED_COURSES, getEnrollmentWindow } from "../../lib/policy";
import { TopNavBar } from "../_components/app-shell";
import { CoursePolicyStatus } from "../_components/course-policy-status";
import { AlertIcon, LockIcon, UnlockIcon } from "../_components/icons";
import { useMockApp } from "../_components/mock-provider";
import { CourseSubmissionDeadline } from "../_components/ui-primitives";

export default function CoursesCatalogPage() {
  const {
    mode,
    course: liveCourse,
    scenario,
    learningPathAccess: pathAccess,
    learningPathLoading,
    enrollmentPaused,
  } = useMockApp();
  if (!liveCourse) return <CoursePolicyStatus title="Courses" />;
  const activeCommitment = scenario.data?.commitment ?? null;
  const catalogItems =
    mode === "live"
      ? PUBLISHED_COURSES.map((item) =>
          item.slug === DEFAULT_COURSE_SLUG ? { ...item, course: liveCourse } : item,
        )
      : PUBLISHED_COURSES;

  const course2Unlocked = !learningPathLoading && isCourse2Accessible(pathAccess);

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-sm"
        aria-labelledby="courses-heading"
      >
        <TopNavBar variant="hero" />

        <div className="page-header-row" style={{ padding: 0 }}>
          <h1 id="courses-heading" className="display-md">
            Courses
          </h1>
          <Link href={LEARNING_PATH_URL} className="btn btn-secondary">
            View {LEARNING_PATH_TITLE} path
          </Link>
        </div>
        <p className="prose">
          Preview lessons and practice quizzes for free, then check each class&apos;s rules and
          deposit before joining.
        </p>
      </section>

      <section className="panel" aria-label="Available courses">
        <div className="catalog-list">
          {catalogItems.map((item) => {
            const { course } = item;
            const { cohort } = course;
            const principal = formatUsdcAmount(cohort.openingPreview.principal, cohort.decimals);
            const duration = mode === "mock"
              ? item.durationLabel
              : cohort.selfPaced ? formatDurationFriendly(cohort.selfPaced.courseDurationSeconds) : null;
            const isEnrolled = Boolean(activeCommitment);
            const enrollmentWindow = mode === "live" ? getEnrollmentWindow(cohort, Date.now()) : "open";
            const canStart = mode === "live" && !isEnrolled && !enrollmentPaused &&
              cohort.openCourse?.canReserveBonus !== false &&
              enrollmentWindow === "open" && (scenario.status === 401 || scenario.data?.canEnroll);

            return (
              <article key={item.slug} className="catalog-row">
                <div className="stack-sm">
                  <div className="path-step-header">
                    <span className="path-step-pill">Step 01</span>
                    <span className="meta-text">{LEARNING_PATH_TITLE}</span>
                  </div>

                  <h2 className="section-h2">
                    <Link href={item.coursePath} className="catalog-title-link">
                      {course.title}
                    </Link>
                  </h2>

                  <p className="prose">{course.description}</p>

                  <p className="meta-text" style={{ margin: 0 }}>
                    {item.lessonsCount} lessons{duration && ` · ${duration}`} · {cohort.maxAttempts} tries allowed
                    {!isEnrolled && (enrollmentWindow === "closed" ? " · Enrollment closed"
                      : enrollmentWindow === "upcoming" ? " · Enrollment opens soon"
                      : enrollmentPaused ? " · Course starts paused"
                      : cohort.openCourse?.canReserveBonus === false ? " · Bonus pool needs funding" : "")}
                  </p>
                </div>

                <div className="stack-md">
                  <dl className="kv-list">
                    <div className="kv-row">
                      <dt>Deposit</dt>
                      <dd className="money">{principal} Test USDC</dd>
                    </div>
                    {cohort.openCourse && (
                      <div className="kv-row">
                        <dt>Bonus for passing</dt>
                        <dd className="money">{formatUsdcAmount(cohort.openCourse.bonus, cohort.decimals)} Test USDC</dd>
                      </div>
                    )}
                    <div className="kv-row">
                      <dt>Submit by</dt>
                      <dd>
                        <CourseSubmissionDeadline
                          cohort={cohort}
                          cutoffAt={isEnrolled ? activeCommitment?.cutoffAt : undefined}
                        />
                      </dd>
                    </div>
                  </dl>

                  <div className="action-row">
                    {canStart && (
                      <Link href={item.rulesPath} className="btn btn-primary">Start course</Link>
                    )}
                    <Link href={item.coursePath} className={canStart || course2Unlocked ? "btn btn-secondary" : "btn btn-primary"}>
                      {isEnrolled || course2Unlocked ? "Review course" : mode === "live" ? "Preview lessons" : "Open course"}
                    </Link>
                    {isEnrolled ? (
                      <Link href="/dashboard" className="btn btn-secondary">
                        My progress
                      </Link>
                    ) : !canStart && (
                      <Link href={item.rulesPath} className="btn btn-secondary">
                        Rules &amp; deposit
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          <article className="catalog-row">
            <div className="stack-sm">
              <div className="path-step-header">
                <span className="path-step-pill">Step 02</span>
                {!learningPathLoading && pathAccess.kind === "unauthenticated" && (
                  <span className="status-badge status-badge-neutral">
                    <LockIcon width={14} height={14} />
                    <span>Sign in required</span>
                  </span>
                )}
                {!learningPathLoading && pathAccess.kind === "unavailable" && (
                  <span className="status-badge status-badge-danger">
                    <AlertIcon width={14} height={14} />
                    <span>Status unavailable</span>
                  </span>
                )}
                {!learningPathLoading && pathAccess.kind === "ready" && !course2Unlocked && (
                  <span className="status-badge status-badge-neutral">
                    <LockIcon width={14} height={14} />
                    <span>Locked</span>
                  </span>
                )}
                {!learningPathLoading && pathAccess.kind === "ready" && course2Unlocked && (
                  <span className="status-badge status-badge-info">
                    <UnlockIcon width={14} height={14} />
                    <span>Available</span>
                  </span>
                )}
              </div>

              <h2 className="section-h2">
                <Link href={COURSE_2_PUBLIC_SUMMARY.coursePath} className="catalog-title-link">
                  {COURSE_2_PUBLIC_SUMMARY.title}
                </Link>
              </h2>

              <p className="prose">{COURSE_2_PUBLIC_SUMMARY.description}</p>

              <p className="meta-text" style={{ margin: 0 }}>
                {COURSE_2_PUBLIC_SUMMARY.exerciseCount} hands-on lab exercises ·{" "}
                {COURSE_2_PUBLIC_SUMMARY.durationLabel} · Part of{" "}
                <Link href={LEARNING_PATH_URL} className="catalog-title-link">
                  {LEARNING_PATH_TITLE}
                </Link>
              </p>
            </div>

            <div className="stack-md">
              <dl className="kv-list">
                <div className="kv-row">
                  <dt>Prerequisite</dt>
                  <dd>{COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle} PASS</dd>
                </div>
                <div className="kv-row">
                  <dt>Access</dt>
                  <dd>
                    {learningPathLoading
                      ? "Checking status..."
                      : pathAccess.kind === "unauthenticated"
                        ? "Sign in to check"
                        : pathAccess.kind === "unavailable"
                          ? "Check unavailable"
                          : course2Unlocked
                            ? "Unlocked for your wallet"
                            : "Requires a confirmed PASS"}
                  </dd>
                </div>
              </dl>

              <div className="action-row">
                <Link
                  href={COURSE_2_PUBLIC_SUMMARY.coursePath}
                  className={course2Unlocked ? "btn btn-primary" : "btn btn-secondary"}
                >
                  {course2Unlocked ? "Open lab" : "View lab overview"}
                </Link>
                <Link href={LEARNING_PATH_URL} className="btn btn-tertiary">
                  Learning path
                </Link>
              </div>
            </div>
          </article>
        </div>
      </section>

      <section className="panel stack-sm" aria-labelledby="catalog-path-heading">
        <span className="section-kicker">Structured sequence</span>
        <div className="page-header-row" style={{ padding: 0 }}>
          <div className="stack-sm">
            <h2 id="catalog-path-heading" className="section-h2">
              {LEARNING_PATH_TITLE} learning path
            </h2>
            <p className="prose">{LEARNING_PATH_DESCRIPTION}</p>
          </div>
          <Link href={LEARNING_PATH_URL} className="btn btn-secondary">
            Open path view
          </Link>
        </div>
      </section>
    </>
  );
}
