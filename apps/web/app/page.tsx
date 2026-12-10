"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { formatDurationFriendly } from "../lib/format";
import { DEFAULT_COURSE_SLUG, getCourseBySlug } from "../lib/policy";
import { StatusChip, commitmentStatus } from "./_components/commitment-status";
import { CourseCatalogGrid } from "./_components/course-catalog";
import { CoursePolicyStatus } from "./_components/course-policy-status";
import { BookIcon, LockIcon, ScaleIcon, UnlockIcon, UploadIcon } from "./_components/icons";
import { useMockApp } from "./_components/mock-provider";
import { DepositSnapshot } from "./_components/deposit-snapshot";
import { InfoTip } from "./_components/info-tip";

interface Stage {
  icon: ReactNode;
  tint: string;
  title: string;
  window: string;
  body: string;
}

export default function HomePage() {
  const { course, scenario } = useMockApp();
  if (!course) return <CoursePolicyStatus title="Lock-In" />;
  const { cohort } = course;
  const commitment = scenario.data?.commitment ?? null;
  const courseItem = getCourseBySlug(DEFAULT_COURSE_SLUG);
  const coursePath = courseItem?.coursePath ?? "/courses";

  const stages: Stage[] = [
    {
      icon: <LockIcon width={18} height={18} />,
      tint: "tint-butter",
      title: "Lock",
      window: cohort.openCourse ? "Any time" : "During enrollment",
      body: "Read the terms, then lock your deposit from your own wallet.",
    },
    {
      icon: <BookIcon width={18} height={18} />,
      tint: "tint-sky",
      title: "Learn",
      window: cohort.selfPaced
        ? `${formatDurationFriendly(cohort.selfPaced.courseDurationSeconds)} from lock`
        : "Until the deadline",
      body: "Work through the lessons and the practice quiz at your pace.",
    },
    {
      icon: <UploadIcon width={18} height={18} />,
      tint: "tint-apricot",
      title: "Submit",
      window: "Before the deadline",
      body: `Send your work. You get ${cohort.maxAttempts} tries.`,
    },
    {
      icon: <ScaleIcon width={18} height={18} />,
      tint: "tint-lilac",
      title: "Review",
      window: `Within ${formatDurationFriendly(cohort.reviewSeconds)}`,
      body: `A reviewer decides. You can appeal for ${formatDurationFriendly(cohort.appealSeconds)} after a fail.`,
    },
    {
      icon: <UnlockIcon width={18} height={18} />,
      tint: "tint-mint",
      title: "Settle",
      window: "After the result is final",
      body: "Your refund goes back to your wallet. A pass also earns a credential.",
    },
  ];

  return (
    <>
      {commitment && (
        <section className="card continue-card" aria-labelledby="continue-heading">
          <div className="stack-xs">
            <span className="section-kicker">Your course</span>
            <h2 id="continue-heading" className="panel-h3">
              {course.title}
            </h2>
            <StatusChip status={commitmentStatus(commitment)} />
          </div>
          <Link href="/dashboard" className="btn btn-secondary">
            Open My learning
          </Link>
        </section>
      )}

      <section className="hero-block tint-butter hero-grid" aria-labelledby="home-heading">
        <div className="stack-lg" style={{ paddingTop: 8 }}>
          <h1 id="home-heading" className="display-xl">
            Finish what you lock.
          </h1>
          <p className="lead">
            {cohort.openCourse
              ? "Lock a refundable deposit. Pass before your deadline to get it back with a bonus."
              : "Lock a refundable deposit. Pass before the deadline to get it all back."}
          </p>
          <div className="action-row">
            <Link href={commitment ? coursePath : "/courses"} className="btn btn-primary">
              {commitment ? "Continue course" : "Browse courses"}
            </Link>
            <Link
              href={commitment ? "/dashboard" : (courseItem?.rulesPath ?? "/courses")}
              className="btn btn-tertiary"
            >
              {commitment ? "See your deposit status" : "Read the full terms"}
            </Link>
          </div>
        </div>

        <DepositSnapshot cohort={cohort} />
      </section>

      <section className="stack-md" aria-labelledby="stages-heading">
        <h2 id="stages-heading" className="section-h2">
          How a commitment runs
        </h2>
        <ol className="home-timeline">
          {stages.map((stage) => (
            <li key={stage.title} className="home-stage">
              <span className={`icon-chip ${stage.tint}`} aria-hidden="true">
                {stage.icon}
              </span>
              <span className="home-stage-head">
                {stage.title}
                <InfoTip label={stage.title}>{stage.body}</InfoTip>
              </span>
              <span className="home-stage-window">{stage.window}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="stack-md" aria-labelledby="home-courses-heading">
        <div className="page-header-row">
          <h2 id="home-courses-heading" className="section-h2">
            Open courses
          </h2>
          <Link href="/courses" className="btn btn-tertiary">
            All courses
          </Link>
        </div>
        <CourseCatalogGrid />
      </section>
    </>
  );
}
