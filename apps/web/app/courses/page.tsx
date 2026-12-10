"use client";

import Link from "next/link";
import { LEARNING_PATH_TITLE, LEARNING_PATH_URL } from "../../lib/learning-path";
import { CourseCatalogGrid } from "../_components/course-catalog";
import { CoursePolicyStatus } from "../_components/course-policy-status";
import { RouteIcon } from "../_components/icons";
import { useMockApp } from "../_components/mock-provider";

export default function CoursesCatalogPage() {
  const { course } = useMockApp();
  if (!course) return <CoursePolicyStatus title="Courses" />;

  return (
    <>
      <section className="panel panel-hero panel-hero-compact stack-sm" aria-labelledby="courses-heading">
        <h1 id="courses-heading" className="display-md">
          Courses
        </h1>
        <p className="lead">Preview any course for free. Lock a deposit when you are ready.</p>
      </section>

      <section aria-label="Available courses">
        <CourseCatalogGrid />
      </section>

      <section className="panel" aria-labelledby="catalog-path-heading">
        <div className="page-header-row">
          <div className="stack-sm">
            <span className="section-kicker" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <RouteIcon width={18} height={18} />
              Learning path
            </span>
            <h2 id="catalog-path-heading" className="section-h2">
              {LEARNING_PATH_TITLE}
            </h2>
          </div>
          <Link href={LEARNING_PATH_URL} className="btn btn-secondary">
            See the path steps
          </Link>
        </div>
      </section>
    </>
  );
}
