"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { consoleApi, shortKey } from "../../../lib/console-api";

export function DemoPassForm() {
  const router = useRouter();
  const [wallets, setWallets] = useState<string[]>([]);
  const [wallet, setWallet] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void consoleApi.demoPassOptions().then((result) => {
      if (current && result.kind === "ok") setWallets(result.data.wallets);
    });
    return () => { current = false; };
  }, []);

  async function sendPass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await consoleApi.sendDemoPass(wallet);
    if (result.kind === "ok") {
      router.push(`/console/results/${encodeURIComponent(result.data.decisionId)}`);
      return;
    }
    setError(result.kind === "error" ? result.message : "Sign in to send a demo result.");
    setBusy(false);
  }

  if (!wallets.length) return null;
  return (
    <details className="callout callout-info">
      <summary>Send a Devnet demo result</summary>
      <form className="stack-md" onSubmit={sendPass}>
        <label className="field">
          <span className="field-label">Demo wallet</span>
          <select className="input" value={wallet} onChange={(event) => setWallet(event.target.value)} disabled={busy} required>
            <option value="">Choose a wallet</option>
            {wallets.map((address) => <option key={address} value={address}>{shortKey(address)}</option>)}
          </select>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row">
          <button className="btn btn-primary" type="submit" disabled={!wallet || busy}>{busy ? "Sending PASS…" : "Send PASS"}</button>
        </div>
      </form>
    </details>
  );
}
