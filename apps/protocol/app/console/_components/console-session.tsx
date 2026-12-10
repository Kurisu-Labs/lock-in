"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from "react";
import { type PartnerMe, consoleApi, signInPath } from "../../../lib/console-api";
import { AppSidebar } from "../../_components/app-sidebar";
import { ChecklistIcon, SlidersIcon } from "../../_components/icons";
import { RetryNotice } from "./retry-notice";

interface ConsoleSessionContextValue {
  partner: PartnerMe;
  setPartner: (next: PartnerMe) => void;
  refreshPartner: () => Promise<void>;
}

const SessionContext = createContext<ConsoleSessionContextValue | null>(null);

export function usePartner(): PartnerMe {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("usePartner must be used inside ConsoleSession.");
  return ctx.partner;
}

export function useConsoleSession(): ConsoleSessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useConsoleSession must be used inside ConsoleSession.");
  return ctx;
}

/** Sends the partner back to sign-in, then to the page they were on. */
export function useSignInRedirect(): () => void {
  const router = useRouter();
  const pathname = usePathname() ?? "/console";
  return useCallback(() => {
    router.replace(signInPath(`${pathname}${window.location.search}`));
  }, [router, pathname]);
}

type State =
  | { kind: "loading" }
  | { kind: "ready"; partner: PartnerMe }
  | { kind: "error"; message: string };

export function ConsoleSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const redirectToSignIn = useSignInRedirect();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await consoleApi.me();
    if (result.kind === "ok") setState({ kind: "ready", partner: result.data });
    else if (result.kind === "unauthenticated") redirectToSignIn();
    else
      setState({
        kind: "error",
        message: result.kind === "error" ? result.message : "Your organization could not be loaded.",
      });
  }, [redirectToSignIn]);

  const refreshPartner = useCallback(async () => {
    const result = await consoleApi.me();
    if (result.kind === "ok") setState({ kind: "ready", partner: result.data });
    else if (result.kind === "unauthenticated") redirectToSignIn();
  }, [redirectToSignIn]);

  const setPartner = useCallback((next: PartnerMe) => {
    setState({ kind: "ready", partner: next });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function signOut() {
    setSigningOut(true);
    setSignOutError(null);
    const result = await consoleApi.signOut();
    if (result.kind === "ok") {
      router.replace("/console/sign-in");
      return;
    }
    setSigningOut(false);
    setSignOutError("Sign-out did not finish. Try again.");
  }

  if (state.kind === "loading") {
    return (
      <section className="panel" aria-busy="true">
        <p className="wide meta" role="status">
          Checking your console session…
        </p>
      </section>
    );
  }

  if (state.kind === "error") {
    return (
      <section className="panel">
        <div className="wide">
          <RetryNotice title="The console could not load" message={state.message} onRetry={load} />
        </div>
      </section>
    );
  }

  const { partner } = state;
  const setupIncomplete = partner.status === "ACTIVE" && partner.setup && !partner.setup.isComplete;

  return (
    <SessionContext.Provider value={{ partner, setPartner, refreshPartner }}>
      <div className="app-frame">
        <AppSidebar
          label="Console"
          items={
            partner.status === "ACTIVE"
              ? [
                  {
                    href: "/console",
                    label: "Results",
                    icon: <ChecklistIcon />,
                    exact: true,
                    also: ["/console/results"],
                  },
                  {
                    href: "/console/setup",
                    label: "Setup",
                    icon: <SlidersIcon />,
                    note: setupIncomplete ? "To do" : undefined,
                  },
                ]
              : []
          }
        >
          <div className="sidebar-card">
            <span className="meta">Organization</span>
            <span className="sidebar-card-title">
              {partner.label && partner.label !== partner.issuerId ? partner.label : partner.issuerId}
            </span>
            {partner.email ? <span className="meta" style={{ overflowWrap: "anywhere" }}>{partner.email}</span> : null}
            <span className="tag tag-devnet">Devnet</span>
            {signOutError ? (
              <span className="meta" role="alert">
                {signOutError}
              </span>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={signOut}
              disabled={signingOut}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </AppSidebar>

        <div className="app-content">
      {partner.status === "PENDING_APPROVAL" ? (
        <section className="panel" aria-labelledby="pending-title">
          <div className="narrow stack-lg">
            <div className="stack-sm">
              <p className="label">Partner onboarding</p>
              <h1 id="pending-title" className="page-title">
                Your application is under review
              </h1>
              <p className="lead">
                The Lock-In team reviews every partner organization before enabling Devnet API
                credentials and commitment policies.
              </p>
            </div>
            <div className="callout callout-info stack-sm">
              <p>
                <strong>Organization:</strong> {partner.label} (
                <span className="mono">{partner.issuerId}</span>)
              </p>
              {partner.email ? (
                <p>
                  <strong>Account:</strong> {partner.email}
                </p>
              ) : null}
              <p>
                <strong>Status:</strong> Pending approval
              </p>
            </div>
            <p className="meta">
              Once approved in the Lock-In internal admin panel, reload this page to complete your
              3-step integration setup (signing key, Devnet policy, and SDK snippet).
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn-primary" onClick={refreshPartner}>
                Check approval status
              </button>
              <Link href="/docs" className="btn btn-secondary">
                Read integration docs
              </Link>
            </div>
          </div>
        </section>
      ) : partner.status === "REJECTED" ? (
        <section className="panel" aria-labelledby="rejected-title">
          <div className="narrow stack-lg">
            <div className="stack-sm">
              <p className="label">Partner onboarding</p>
              <h1 id="rejected-title" className="page-title">
                Partner request was not approved
              </h1>
              <p className="lead">
                Your application for <strong>{partner.label}</strong> was not approved at this time.
              </p>
            </div>
            {partner.rejectionReason ? (
              <div className="form-error" role="status">
                <strong>Reason:</strong> {partner.rejectionReason}
              </div>
            ) : null}
            <p className="meta">
              Contact the Lock-In team if you have updated details about your platform or pilot scope.
            </p>
          </div>
        </section>
      ) : (
        children
      )}
        </div>
      </div>
    </SessionContext.Provider>
  );
}
