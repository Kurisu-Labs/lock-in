"use client";

import { TopNavBar } from "./app-shell";
import { useMockApp } from "./mock-provider";

export function CoursePolicyStatus({ title }: { title: string }) {
  const { courseLoading, simulateRetrySync } = useMockApp();

  return (
    <section className="panel panel-hero panel-hero-compact stack-md" aria-labelledby="course-policy-heading">
      <TopNavBar variant="hero" />
      <h1 id="course-policy-heading" className="display-md">{title}</h1>
      <p className="prose" role="status">
        {courseLoading ? "Loading class details…" : "Could not load the current class details from Devnet."}
      </p>
      {!courseLoading && (
        <div className="action-row">
          <button type="button" className="btn btn-primary" onClick={simulateRetrySync}>Try again</button>
        </div>
      )}
    </section>
  );
}
