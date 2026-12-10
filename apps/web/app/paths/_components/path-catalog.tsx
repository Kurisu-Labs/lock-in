"use client";

import Link from "next/link";
import { PUBLISHED_PATHS, type PublishedPath } from "../../../lib/learning-path";
import { StatusChip, type StatusView } from "../../_components/commitment-status";
import { CheckIcon, ClockIcon, LockIcon, RouteIcon } from "../../_components/icons";
import { useMockApp } from "../../_components/mock-provider";

const PATH_TINTS = ["tint-lilac", "tint-sky", "tint-mint", "tint-apricot"] as const;

function PathCard({ path, tint }: { path: PublishedPath; tint: string }) {
  const { learningPathAccess: access, learningPathLoading } = useMockApp();
  const stepStatus = new Map(
    !learningPathLoading && access.kind === "ready"
      ? access.path.steps.map((step) => [step.slug, step.status] as const)
      : [],
  );
  const passed = path.steps.filter((step) => stepStatus.get(step.slug) === "PASSED").length;
  const total = path.steps.length;

  let status: StatusView | null = null;
  if (learningPathLoading) {
    status = null;
  } else if (access.kind === "unauthenticated") {
    status = { label: "Sign in to track", tone: "neutral", icon: <LockIcon width={14} height={14} /> };
  } else if (access.kind === "ready") {
    status =
      passed === total
        ? { label: "Completed", tone: "success", icon: <CheckIcon width={14} height={14} /> }
        : { label: `${passed} of ${total} passed`, tone: "info", icon: <RouteIcon width={14} height={14} /> };
  }

  return (
    <article className={`card card-link course-card path-card ${tint}`}>
      <div className="course-card-band">
        <span>Path · {total} courses</span>
        {status && <StatusChip status={status} />}
      </div>
      <div className="course-card-body">
        <h2 className="course-card-title">
          <Link href={path.url} className="stretched-link">
            {path.title}
          </Link>
        </h2>
        <p className="course-card-summary">{path.description}</p>
        <ol className="path-card-steps">
          {path.steps.map((step) => {
            const done = stepStatus.get(step.slug) === "PASSED";
            return (
              <li key={step.slug} className="path-card-step" data-done={done || undefined}>
                <span className="path-card-mark" aria-hidden="true">
                  {done ? <CheckIcon width={14} height={14} /> : step.stepNumber}
                </span>
                <span>
                  {step.title}
                  {done && <span className="sr-only"> (passed)</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="course-card-meta">
        <span className="course-card-meta-item">
          <RouteIcon width={16} height={16} />
          {total} steps
        </span>
        <span className="course-card-meta-item">
          <ClockIcon width={16} height={16} />
          {path.steps.map((step) => step.durationLabel).join(" + ")}
        </span>
      </div>
    </article>
  );
}

export function PathCatalog() {
  return (
    <>
      <section className="panel panel-hero panel-hero-compact stack-sm" aria-labelledby="paths-heading">
        <h1 id="paths-heading" className="display-md">
          Paths
        </h1>
        <p className="lead">Courses in a set order. Passing one opens the next.</p>
      </section>

      <section aria-label="Available paths">
        <div className="course-grid">
          {PUBLISHED_PATHS.map((path, index) => (
            <PathCard key={path.id} path={path} tint={PATH_TINTS[index % PATH_TINTS.length]} />
          ))}
        </div>
      </section>
    </>
  );
}
