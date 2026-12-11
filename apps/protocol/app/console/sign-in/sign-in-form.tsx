"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { consoleApi, safeConsolePath } from "../../../lib/console-api";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeConsolePath(params.get("next"));
  const returning = params.get("next") !== null;

  const emailFieldId = useId();
  const passwordFieldId = useId();
  const errorRef = useRef<HTMLDivElement>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void consoleApi.me().then((result) => {
      if (!cancelled && result.kind === "ok") {
        router.replace(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router, next]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError("Enter a valid work email address.");
      return;
    }
    if (password.length < 8) {
      setError("Enter your password (at least 8 characters).");
      return;
    }

    setBusy(true);
    const result = await consoleApi.loginWithEmail(normalizedEmail, password);
    if (result.kind !== "ok") {
      setBusy(false);
      setError(
        result.kind === "error"
          ? result.message
          : result.kind === "unauthenticated"
            ? "Invalid email or password."
            : "Sign-in could not be completed. Try again.",
      );
      return;
    }

    router.replace(next);
  }

  return (
    <div className="stack-lg">
      {returning ? (
        <p className="callout callout-info" role="status">
          Sign in to continue. You will return to the page you opened.
        </p>
      ) : null}

      <form className="stack-md" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor={emailFieldId} className="field-label">
            Email
          </label>
          <input
            id={emailFieldId}
            className="input"
            type="email"
            name="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={error?.startsWith("Enter a valid work email") ? true : undefined}
            placeholder="you@organization.com"
            disabled={busy}
          />
        </div>

        <div className="field">
          <div
            className="btn-row"
            style={{ justifyContent: "space-between", alignItems: "baseline" }}
          >
            <label htmlFor={passwordFieldId} className="field-label">
              Password
            </label>
            <button
              type="button"
              className="btn btn-quiet btn-small"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-pressed={showPassword}
              disabled={busy}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <input
            id={passwordFieldId}
            className="input"
            type={showPassword ? "text" : "password"}
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={error?.startsWith("Enter your password") ? true : undefined}
            disabled={busy}
          />
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <div ref={errorRef} tabIndex={-1} role="alert" className="form-error" hidden={!error}>
        {error}
      </div>

      <p className="meta auth-foot">
        New organization? <Link href="/console/sign-up">Request partner access</Link>
      </p>
    </div>
  );
}
