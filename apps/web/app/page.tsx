"use client";

import Link from "next/link";
import { formatDurationFriendly, formatSlashPercent } from "../lib/format";
import { PUBLISHED_COURSES } from "../lib/policy";
import { TopNavBar } from "./_components/app-shell";
import { CoursePolicyStatus } from "./_components/course-policy-status";
import { useMockApp } from "./_components/mock-provider";

export default function HomePage() {
  const { course, scenario } = useMockApp();
  if (!course) return <CoursePolicyStatus title="Lock-In" />;
  const { cohort } = course;
  const slashPercent = Math.round(cohort.slashBps / 100);
  const failRefundPercent = 100 - slashPercent;
  const hasCommitment = Boolean(scenario.data?.commitment);

  return (
    <>
      <section className="panel panel-hero" aria-labelledby="home-heading">
        <TopNavBar variant="hero" />

        <div className="hero-split">
          <div className="stack-md">
            <h1 id="home-heading" className="display-xl">
              Finish what you lock.
            </h1>

            <p className="prose">
              {cohort.openCourse
                ? "Start when you are ready. Pass before your deadline to get your deposit and a fixed bonus."
                : "Put down a refundable deposit when you start a course. Finish your lessons before the deadline and get every cent back."}
            </p>

            <div className="action-row">
              <Link href="/courses" className="btn btn-primary">
                Browse courses
              </Link>
              <Link href="/dashboard" className="btn btn-tertiary">
                {hasCommitment ? "View my progress" : "My progress"}
              </Link>
            </div>
          </div>

          <aside className="deposit-slip" aria-label="Study deposit overview">
            <div className="stack-sm" style={{ gap: 4 }}>
              <span className="section-kicker">How Lock-In works</span>
              <h2 className="section-h2">Refundable study deposit</h2>
            </div>

            <p className="slip-figure">
              <span className="money">100%</span> refunded on pass
            </p>

            <dl className="kv-list">
              <div className="kv-row">
                <dt>Platform fee</dt>
                <dd className="money">0%</dd>
              </div>
              <div className="kv-row">
                <dt>Second chance</dt>
                <dd>1 free retake</dd>
              </div>
              <div className="kv-row">
                <dt>Fair review</dt>
                <dd>{formatDurationFriendly(cohort.appealSeconds)} appeal window</dd>
              </div>
            </dl>

            <div>
              <Link href="/courses" className="btn btn-secondary" style={{ width: "100%" }}>
                See open courses ({PUBLISHED_COURSES.length})
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <section className="panel" aria-labelledby="how-deposit-heading">
        <div className="ledger-split">
          <div className="stack-md">
            <h2 id="how-deposit-heading" className="section-h2">
              How the deposit works
            </h2>
            <p className="prose">
              Every course sets a clear deposit and deadline up front. No platform fee and no hidden
              charges.
            </p>
            <div>
              <Link href="/courses" className="btn btn-tertiary">
                Explore available courses
              </Link>
            </div>
          </div>

          <div className="ledger-rows">
            <div className="ledger-row">
              <span className="ledger-row-title">Pass before the deadline</span>
              <span className="money ledger-row-value">100% refunded</span>
              <p className="ledger-row-note">
                Your full deposit is refunded as soon as your work passes review.
              </p>
            </div>

            <div className="ledger-row">
              <span className="ledger-row-title">Miss the deadline or fail</span>
              <span className="ledger-row-value">
                <span className="money">{failRefundPercent}% refunded</span>{" "}
                <span className="meta-text" aria-hidden="true">
                  ·
                </span>{" "}
                <span className="money">{formatSlashPercent(cohort.slashBps)} forfeited</span>
              </span>
              <p className="ledger-row-note">
                Only after your free retake and a {formatDurationFriendly(cohort.appealSeconds)}{" "}
                appeal window.
              </p>
            </div>

            <div className="ledger-row">
              <span className="ledger-row-title">Review takes too long</span>
              <span className="money ledger-row-value">100% refunded</span>
              <p className="ledger-row-note">
                If reviewers miss their {formatDurationFriendly(cohort.reviewSeconds)} deadline, you
                receive a full refund.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
