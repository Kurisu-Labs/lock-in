import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultsView } from "./results-view";

export const metadata: Metadata = {
  title: "Console",
};

export default function ConsolePage() {
  return (
    <Suspense
      fallback={
        <section className="workspace-page">
          <p className="wide meta">Loading results…</p>
        </section>
      }
    >
      <ResultsView />
    </Suspense>
  );
}
