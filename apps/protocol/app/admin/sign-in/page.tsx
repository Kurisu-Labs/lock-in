import type { Metadata } from "next";
import { AdminSignIn } from "./sign-in";

export const metadata: Metadata = {
  title: "Admin sign-in",
  robots: { index: false },
};

export default function AdminSignInPage() {
  return (
    <section className="panel" aria-labelledby="admin-sign-in">
      <div className="narrow stack-md">
        <h1 id="admin-sign-in" className="page-title">Admin sign-in</h1>
        <p className="lead">Sign in with your registered admin wallet to manage Learn or monitor Protocol.</p>
        <AdminSignIn />
      </div>
    </section>
  );
}
