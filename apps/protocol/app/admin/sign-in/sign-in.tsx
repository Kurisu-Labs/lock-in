"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "../../../lib/admin-api";
import { connectPhantom, signWithPhantom, walletErrorMessage } from "../../../lib/phantom";

export function AdminSignIn() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openSession() {
    setBusy(true);
    setError(null);
    try {
      const wallet = await connectPhantom();
      const challenge = await adminApi.challenge(wallet);
      if (!challenge.ok) throw new Error(challenge.message);
      const signature = await signWithPhantom(challenge.data.message);
      const result = await adminApi.signIn(challenge.data.challengeId, signature);
      if (!result.ok) throw new Error(result.message);
      router.replace("/admin");
    } catch (cause) {
      setError(walletErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-md">
      {error && <p className="callout callout-fail" role="alert">{error}</p>}
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={openSession} disabled={busy}>
          {busy ? "Waiting for Phantom…" : "Sign in with Phantom"}
        </button>
        <Link href="/console/sign-in" className="btn btn-secondary">Partner sign-in</Link>
      </div>
    </div>
  );
}
