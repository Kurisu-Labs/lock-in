"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { adminApi } from "../../../lib/admin-api";

export function AdminSignIn() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void adminApi.me().then((result) => {
      if (!cancelled && result.ok) {
        router.replace("/admin");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);

    const result = await adminApi.signIn(
      String(fields.get("email")),
      String(fields.get("password")),
    );
    if (result.ok) {
      router.replace("/admin");
      return;
    }
    setError(result.message);
    setBusy(false);
  }

  return (
    <form className="stack-md" method="post" onSubmit={handleSubmit}>
      <label className="field">
        <span className="field-label">Team email</span>
        <input
          className="input"
          type="email"
          name="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          disabled={busy}
        />
      </label>
      <label className="field">
        <span className="field-label">Password</span>
        <input
          className="input"
          type="password"
          name="password"
          autoComplete="current-password"
          minLength={12}
          maxLength={128}
          required
          disabled={busy}
        />
      </label>
      {error && (
        <p className="callout callout-fail" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
