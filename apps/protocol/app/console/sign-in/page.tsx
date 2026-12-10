import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Console sign-in",
  description: "Sign in to the Lock-In Protocol console with a registered console key.",
  robots: { index: false },
};

export default function ConsoleSignInPage() {
  return (
    <section className="panel" aria-labelledby="sign-in-title">
      <div className="narrow stack-lg">
        <div className="stack-sm">
          <h1 id="sign-in-title" className="page-title">
            Sign in to the console
          </h1>
          <p className="lead">
            See every result your platform sent to Lock-In and what happened on Devnet. Sign in with
            a console key registered for your issuer. A console key can view results but cannot
            send them.
          </p>
        </div>
        <Suspense fallback={<p className="meta">Loading the sign-in form…</p>}>
          <SignInForm />
        </Suspense>
      </div>
    </section>
  );
}
