import type { Metadata } from "next";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = {
  title: "Request partner access",
  description: "Register your organization for the Lock-In Protocol B2B console on Solana Devnet.",
  robots: { index: false },
};

export default function ConsoleSignUpPage() {
  return (
    <section className="panel" aria-labelledby="sign-up-title">
      <div className="narrow stack-lg">
        <div className="stack-sm">
          <h1 id="sign-up-title" className="page-title">
            Request partner access
          </h1>
          <p className="lead">
            Register your organization to integrate Lock-In Protocol into your own platform. Once
            the Lock-In team approves your application, you can configure your signing key,
            commitment policy, and SDK inside the console.
          </p>
        </div>
        <SignUpForm />
      </div>
    </section>
  );
}
