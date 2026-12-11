"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { type PartnerMe, consoleApi, signInPath } from "../../../lib/console-api";
import { AppSidebar } from "../../_components/app-sidebar";
import { CheckIcon, ChecklistIcon, SlidersIcon } from "../../_components/icons";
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
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  return useCallback(() => {
    router.replace(signInPath(`${pathnameRef.current}${window.location.search}`));
  }, [router]);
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
        message:
          result.kind === "error" ? result.message : "Your organization could not be loaded.",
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
      <section className="workspace-page" aria-busy="true">
        <p className="wide meta" role="status">
          Checking your console session…
        </p>
      </section>
    );
  }

  if (state.kind === "error") {
    return (
      <section className="workspace-page">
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
              {partner.label && partner.label !== partner.issuerId
                ? partner.label
                : partner.issuerId}
            </span>
            {partner.email ? (
              <span className="meta" style={{ overflowWrap: "anywhere" }}>
                {partner.email}
              </span>
            ) : null}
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
            <section className="status-page" aria-labelledby="pending-title">
              <div className="stack-xs">
                <h1 id="pending-title" className="page-title">
                  We&apos;re reviewing {partner.label}
                </h1>
                <p className="lead">
                  You can set up keys and a policy as soon as you are approved.
                </p>
              </div>
              <ol className="status-timeline" aria-label="Partner onboarding">
                <li data-state="done">
                  <span className="status-dot" aria-hidden="true">
                    <CheckIcon />
                  </span>
                  <span>
                    <strong>Applied</strong>
                    <span className="meta">Request received</span>
                  </span>
                </li>
                <li data-state="current" aria-current="step">
                  <span className="status-dot" aria-hidden="true">
                    2
                  </span>
                  <span>
                    <strong>Lock-In review</strong>
                    <span className="meta">The team checks your organization</span>
                  </span>
                </li>
                <li data-state="upcoming">
                  <span className="status-dot" aria-hidden="true">
                    3
                  </span>
                  <span>
                    <strong>Set up keys and a policy</strong>
                    <span className="meta">Three short steps in the Console</span>
                  </span>
                </li>
              </ol>
              <dl className="kv status-kv">
                <div className="kv-row">
                  <dt>Organization</dt>
                  <dd>{partner.label}</dd>
                </div>
                <div className="kv-row">
                  <dt>Issuer ID</dt>
                  <dd className="mono">{partner.issuerId}</dd>
                </div>
                {partner.email ? (
                  <div className="kv-row">
                    <dt>Account</dt>
                    <dd>{partner.email}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="btn-row">
                <button type="button" className="btn btn-primary" onClick={refreshPartner}>
                  Check status
                </button>
                <Link href="/docs" className="btn btn-tertiary">
                  Read the integration guide
                </Link>
              </div>
            </section>
          ) : partner.status === "REJECTED" ? (
            <section className="status-page" aria-labelledby="rejected-title">
              <h1 id="rejected-title" className="page-title">
                Request not approved
              </h1>
              {partner.rejectionReason ? (
                <div className="callout callout-fail" role="status">
                  <strong>Reason:</strong> {partner.rejectionReason}
                </div>
              ) : null}
              <p className="meta">
                If your platform or pilot scope has changed, contact the Lock-In team.
              </p>
            </section>
          ) : (
            children
          )}
        </div>
      </div>
    </SessionContext.Provider>
  );
}
