import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultDetailView } from "./result-detail";

export const metadata: Metadata = {
  title: "Result",
};

export default async function ResultPage({ params }: { params: Promise<{ decisionId: string }> }) {
  const { decisionId } = await params;
  return (
    <Suspense
      fallback={
        <section className="workspace-page">
          <p className="wide meta">Loading the result…</p>
        </section>
      }
    >
      <ResultDetailView decisionId={decisionId} />
    </Suspense>
  );
}
