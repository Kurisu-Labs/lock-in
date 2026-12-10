import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "../../_components/auth-card";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Console sign-in",
  description: "Sign in to the Lock-In Protocol console with your partner email and password.",
  robots: { index: false },
};

export default function ConsoleSignInPage() {
  return (
    <AuthCard
      titleId="sign-in-title"
      title="Sign in to the Console"
      lead="Track every result you send to Lock-In."
    >
      <Suspense fallback={<p className="meta">Loading the sign-in form…</p>}>
        <SignInForm />
      </Suspense>
    </AuthCard>
  );
}
