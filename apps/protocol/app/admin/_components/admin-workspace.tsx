"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { type AdminIdentity, type AdminRole, adminApi } from "../../../lib/admin-api";
import { LearnReviews } from "./learn-reviews";
import { ProtocolOverview } from "./protocol-overview";

const names: Record<AdminRole, string> = { learn: "Learn", protocol: "Protocol" };

export function AdminWorkspace({ section }: { section?: AdminRole }) {
  const router = useRouter();
  const [identity, setIdentity] = useState<AdminIdentity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const redirectToLogin = useCallback(() => router.replace("/admin/sign-in"), [router]);

  const loadIdentity = useCallback(async () => {
    setError(null);
    const response = await adminApi.me();
    if (response.ok) setIdentity(response.data);
    else if (response.status === 401) redirectToLogin();
    else setError(response.message);
  }, [redirectToLogin]);

  useEffect(() => {
    void loadIdentity();
  }, [loadIdentity]);

  async function signOut() {
    setSigningOut(true);
    const result = await adminApi.signOut();
    if (result.ok) {
      setIdentity(null);
      redirectToLogin();
    } else setError(result.message);
    setSigningOut(false);
  }

  const active = section ?? identity?.roles[0];

  return (
    <div className="stack-lg">
      <section className="panel stack-md" aria-labelledby="admin-heading">
        <div className="admin-toolbar">
          <h1 id="admin-heading" className="page-title">Admin</h1>
          {identity && (
            <div className="admin-toolbar">
              <span className="mono" title={identity.wallet}>
                {identity.wallet.slice(0, 6)}…{identity.wallet.slice(-4)}
              </span>
              <button type="button" className="btn btn-secondary" onClick={signOut} disabled={signingOut}>
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          )}
        </div>
        {identity && (
          <nav className="btn-row" aria-label="Admin sections">
            {identity.roles.map((role) => (
              <Link key={role} href={`/admin/${role}`} aria-current={role === active ? "page" : undefined}
                className={role === active ? "btn btn-primary" : "btn btn-secondary"}>
                {names[role]}
              </Link>
            ))}
          </nav>
        )}
        {error && (
          <div className="stack-sm">
            <p role="alert">{error}</p>
            <button type="button" className="btn btn-secondary" onClick={loadIdentity}>Retry</button>
          </div>
        )}
        {!error && !identity && <p className="meta" role="status">Checking admin access…</p>}
        {identity && active && !identity.roles.includes(active) && (
          <p role="status">Your wallet does not have access to {names[active]} administration.</p>
        )}
      </section>
      {active === "learn" && identity?.roles.includes(active) && <LearnReviews onSessionEnd={redirectToLogin} />}
      {active === "protocol" && identity?.roles.includes(active) && <ProtocolOverview onSessionEnd={redirectToLogin} />}
    </div>
  );
}
