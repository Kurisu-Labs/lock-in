"use client";

import Link from "next/link";
import { formatUsdcAmount } from "../../lib/format";
import { PUBLISHED_COURSES } from "../../lib/policy";
import { TopNavBar } from "../_components/app-shell";
import { useMockApp } from "../_components/mock-provider";
import { DeadlineValue } from "../_components/ui-primitives";

export default function CoursesCatalogPage() {
  const { mode, course: liveCourse, scenario, enrollmentPaused } = useMockApp();
  const activeCommitment = scenario.data?.commitment ?? null;
  const catalogItems =
    mode === "live"
      ? PUBLISHED_COURSES.map((item) => ({ ...item, course: liveCourse }))
      : PUBLISHED_COURSES;

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-sm"
        aria-labelledby="courses-heading"
      >
        <TopNavBar variant="hero" />

        <h1 id="courses-heading" className="display-md">
          Courses
        </h1>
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
            const isEnrolled = Boolean(activeCommitment);

            return (
              <article key={item.slug} className="catalog-row">
                <div className="stack-sm">
                  <h2 className="section-h2">
                    <Link href={item.coursePath} className="catalog-title-link">
                      {course.title}
                    </Link>
                  </h2>

                  <p className="prose">{course.description}</p>

                  <p className="meta-text" style={{ margin: 0 }}>
                    {item.lessonsCount} lessons · {item.durationLabel} · {cohort.maxAttempts} tries
                    allowed
                    {enrollmentPaused && !isEnrolled ? " · Sign-ups paused" : ""}
                  </p>
                </div>

                <div className="stack-md">
                  <dl className="kv-list">
                    <div className="kv-row">
                      <dt>Deposit</dt>
                      <dd className="money">{principal} Test USDC</dd>
                    </div>
                    <div className="kv-row">
                      <dt>Submit by</dt>
                      <dd>
                        <DeadlineValue iso={cohort.courseDeadlineAt} showRemaining />
                      </dd>
                    </div>
                  </dl>

                  <div className="action-row">
                    <Link href={item.coursePath} className="btn btn-primary">
                      Open course
                    </Link>
                    {isEnrolled ? (
                      <Link href="/dashboard" className="btn btn-secondary">
                        My progress
                      </Link>
                    ) : (
                      <Link href={item.rulesPath} className="btn btn-secondary">
                        Rules &amp; deposit
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}
