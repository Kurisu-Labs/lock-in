import type { Metadata } from "next";
import { AuthCard } from "../../_components/auth-card";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = {
  title: "Request partner access",
  description: "Register your organization for the Lock-In Protocol console on Solana Devnet.",
  robots: { index: false },
};

export default function ConsoleSignUpPage() {
  return (
    <AuthCard
      titleId="sign-up-title"
      title="Request partner access"
      lead="The Lock-In team reviews each organization, then you set up keys and a policy."
    >
      <SignUpForm />
    </AuthCard>
  );
}
