import type { Metadata } from "next";
import { AuthCard } from "../../_components/auth-card";
import { AdminSignIn } from "./sign-in";

export const metadata: Metadata = {
  title: "Admin sign-in",
  robots: { index: false },
};

export default function AdminSignInPage() {
  return (
    <AuthCard titleId="admin-sign-in" title="Admin sign-in" lead="For the Lock-In team.">
      <AdminSignIn />
    </AuthCard>
  );
}
