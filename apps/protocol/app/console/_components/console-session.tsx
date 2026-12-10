"use client";

import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from "react";
import { type PartnerMe, consoleApi, signInPath } from "../../../lib/console-api";
import { RetryNotice } from "./retry-notice";

const SessionContext = createContext<PartnerMe | null>(null);

export function usePartner(): PartnerMe {
  const partner = useContext(SessionContext);
  if (!partner) throw new Error("usePartner must be used inside ConsoleSession.");
  return partner;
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
        message: result.kind === "error" ? result.message : "Your issuer could not be loaded.",
      });
  }, [redirectToSignIn]);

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
  return (
    <SessionContext.Provider value={partner}>
      <section className="console-bar" aria-label="Signed-in issuer">
        <div className="console-bar-inner">
          <div className="console-who">
            <span className="label">Organization</span>
            <span className="console-issuer">
              {partner.label && partner.label !== partner.issuerId ? partner.label : partner.issuerId}
            </span>
            {partner.email ? <span className="meta">{partner.email}</span> : null}
            <span className="tag tag-devnet">Devnet</span>
          </div>
          <div className="console-bar-actions">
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
        </div>
      </section>
      {children}
    </SessionContext.Provider>
  );
}
