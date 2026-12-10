"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { consoleApi } from "../../../lib/console-api";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignUpForm() {
  const router = useRouter();
  const orgFieldId = useId();
  const emailFieldId = useId();
  const passwordFieldId = useId();
  const websiteFieldId = useId();
  const descFieldId = useId();
  const errorRef = useRef<HTMLDivElement>(null);

  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const org = organizationName.trim();
    if (org.length < 2 || org.length > 80) {
      setError("Enter your organization name (2 to 80 characters).");
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError("Enter a valid work email address.");
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    const trimmedWebsite = websiteUrl.trim();
    if (trimmedWebsite && !trimmedWebsite.startsWith("https://")) {
      setError("Website URL must start with https://.");
      return;
    }

    setBusy(true);
    const result = await consoleApi.registerAccount({
      organizationName: org,
      email: normalizedEmail,
      password,
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(trimmedWebsite ? { websiteUrl: trimmedWebsite } : {}),
    });
    if (result.kind !== "ok") {
      setBusy(false);
      setError(
        result.kind === "error"
          ? result.message
          : "Registration could not be completed. Try again.",
      );
      return;
    }

    router.replace("/console");
  }

  return (
    <div className="stack-lg">
      <form className="stack-md" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor={orgFieldId} className="field-label">
            Organization name
          </label>
          <input
            id={orgFieldId}
            className="input"
            type="text"
            name="organizationName"
            autoComplete="organization"
            value={organizationName}
            onChange={(event) => setOrganizationName(event.target.value)}
            placeholder="Acme Academy"
            disabled={busy}
          />
        </div>

        <div className="field">
          <label htmlFor={emailFieldId} className="field-label">
            Work email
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
            placeholder="you@organization.com"
            disabled={busy}
          />
        </div>

        <div className="field">
          <div className="btn-row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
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
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            disabled={busy}
          />
        </div>

        <div className="field">
          <label htmlFor={websiteFieldId} className="field-label">
            Website (optional)
          </label>
          <input
            id={websiteFieldId}
            className="input"
            type="url"
            name="websiteUrl"
            value={websiteUrl}
            onChange={(event) => setWebsiteUrl(event.target.value)}
            placeholder="https://organization.com"
            disabled={busy}
          />
        </div>

        <div className="field">
          <label htmlFor={descFieldId} className="field-label">
            How will your platform use Lock-In? (optional)
          </label>
          <textarea
            id={descFieldId}
            className="input"
            rows={3}
            maxLength={400}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="e.g. Cohort-based developer bootcamp with refundable completion stakes."
            disabled={busy}
          />
        </div>

        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Submitting request…" : "Submit partner request"}
          </button>
          <Link href="/console/sign-in" className="btn btn-secondary">
            Sign in
          </Link>
        </div>
      </form>

      <div ref={errorRef} tabIndex={-1} role="alert" className="form-error" hidden={!error}>
        {error}
      </div>

      <p className="meta">
        Already have an account? <Link href="/console/sign-in">Sign in to the console</Link>.
      </p>
    </div>
  );
}
