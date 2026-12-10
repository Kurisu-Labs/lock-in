"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { type AdminIdentity, type AdminRole, adminApi } from "../../../lib/admin-api";
import { AppSidebar } from "../../_components/app-sidebar";
import { BookIcon, ScaleIcon } from "../../_components/icons";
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

  const sectionIcons: Record<AdminRole, ReactNode> = {
    learn: <BookIcon />,
    protocol: <ScaleIcon />,
  };

  return (
    <div className="app-frame">
      <AppSidebar
        label="Admin"
        items={(identity?.roles ?? []).map((role) => ({
          href: `/admin/${role}`,
          label: names[role],
          icon: sectionIcons[role],
          also: role === active ? ["/admin"] : [],
          exact: true,
        }))}
      >
        {identity && (
          <div className="sidebar-card">
            <span className="meta">Signed in as</span>
            <span className="sidebar-card-title admin-wallet">{identity.email}</span>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={signOut}
              disabled={signingOut}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        )}
      </AppSidebar>

      <div className="app-content">
        <section className="stack-sm" aria-labelledby="admin-heading">
          <h1 id="admin-heading" className="page-title">
            {active ? `${names[active]} admin` : "Admin"}
          </h1>
          {error && (
            <div className="stack-sm">
              <p role="alert">{error}</p>
              <button type="button" className="btn btn-secondary" onClick={loadIdentity}>
                Retry
              </button>
            </div>
          )}
          {!error && !identity && (
            <p className="meta" role="status">
              Checking admin access…
            </p>
          )}
          {identity && active && !identity.roles.includes(active) && (
            <p role="status">
              Your account does not have access to {names[active]} administration.
            </p>
          )}
        </section>
        {active === "learn" && identity?.roles.includes(active) && (
          <LearnReviews onSessionEnd={redirectToLogin} />
        )}
        {active === "protocol" && identity?.roles.includes(active) && (
          <ProtocolOverview onSessionEnd={redirectToLogin} />
        )}
      </div>
    </div>
  );
}
