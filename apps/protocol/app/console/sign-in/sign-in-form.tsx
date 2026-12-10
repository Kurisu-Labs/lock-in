"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { consoleApi, safeConsolePath } from "../../../lib/console-api";
import { connectPhantom, hasPhantom, signWithPhantom, walletErrorMessage } from "../../../lib/phantom";
import { CodeBlock } from "../../_components/code-block";

const ISSUER_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;

type Step = "idle" | "connecting" | "signing" | "finishing";

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeConsolePath(params.get("next"));
  const returning = params.get("next") !== null;

  const issuerFieldId = useId();
  const issuerHintId = useId();
  const keyFieldId = useId();
  const sigFieldId = useId();
  const errorRef = useRef<HTMLDivElement>(null);

  const [issuerId, setIssuerId] = useState("");
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [phantomFound, setPhantomFound] = useState(true);
  const [manualKey, setManualKey] = useState("");
  const [manualChallenge, setManualChallenge] = useState<{ id: string; message: string } | null>(
    null,
  );
  const [manualSignature, setManualSignature] = useState("");

  useEffect(() => {
    setPhantomFound(hasPhantom());
  }, []);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const busy = step !== "idle";

  function checkIssuer(): string | null {
    const value = issuerId.trim();
    if (!ISSUER_PATTERN.test(value)) {
      setError("Enter your issuer ID: 3 to 64 lowercase letters, digits, or hyphens.");
      return null;
    }
    return value;
  }

  async function finish(challengeId: string, signature: string) {
    setStep("finishing");
    const session = await consoleApi.createSession(challengeId, signature);
    if (session.kind !== "ok") {
      setStep("idle");
      setError(
        session.kind === "error"
          ? session.message
          : "The sign-in could not be completed. Start again.",
      );
      return;
    }
    router.replace(next);
  }

  async function signInWithPhantom(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const issuer = checkIssuer();
    if (!issuer) return;
    try {
      setStep("connecting");
      const publicKey = await connectPhantom();
      const challenge = await consoleApi.challenge(issuer, publicKey);
      if (challenge.kind !== "ok") {
        setStep("idle");
        setError(challenge.kind === "error" ? challenge.message : "Sign-in could not start.");
        return;
      }
      setStep("signing");
      const signature = await signWithPhantom(challenge.data.message);
      await finish(challenge.data.challengeId, signature);
    } catch (caught) {
      setStep("idle");
      setError(walletErrorMessage(caught));
    }
  }

  async function startManual() {
    setError(null);
    const issuer = checkIssuer();
    if (!issuer) return;
    const key = manualKey.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key)) {
      setError("Enter the console key's public key in Base58.");
      return;
    }
    setStep("connecting");
    const challenge = await consoleApi.challenge(issuer, key);
    setStep("idle");
    if (challenge.kind !== "ok") {
      setError(challenge.kind === "error" ? challenge.message : "Sign-in could not start.");
      return;
    }
    setManualChallenge({ id: challenge.data.challengeId, message: challenge.data.message });
  }

  async function finishManual() {
    setError(null);
    if (!manualChallenge) return;
    const signature = manualSignature.trim();
    if (!/^[A-Za-z0-9+/]{86}==$/.test(signature)) {
      setError("Paste the 64-byte Ed25519 signature in base64. It ends with ==.");
      return;
    }
    await finish(manualChallenge.id, signature);
  }

  const primaryLabel =
    step === "connecting"
      ? "Connecting to Phantom…"
      : step === "signing"
        ? "Approve the message in Phantom…"
        : step === "finishing"
          ? "Signing in…"
          : "Sign in with Phantom";

  return (
    <div className="stack-lg">
      {returning ? (
        <p className="callout callout-info" role="status">
          Sign in to continue. You will return to the page you opened.
        </p>
      ) : null}

      <form className="stack-md" onSubmit={signInWithPhantom} noValidate>
        <div className="field">
          <label htmlFor={issuerFieldId} className="field-label">
            Issuer ID
          </label>
          <input
            id={issuerFieldId}
            className="input mono"
            name="issuerId"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="text"
            value={issuerId}
            onChange={(event) => setIssuerId(event.target.value)}
            aria-describedby={issuerHintId}
            aria-invalid={error?.startsWith("Enter your issuer ID") ? true : undefined}
            placeholder="acme-academy"
          />
          <p id={issuerHintId} className="meta">
            The same ID your platform puts in every signed result.
          </p>
        </div>

        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {primaryLabel}
          </button>
        </div>
        {!phantomFound ? (
          <p className="meta">
            Phantom was not found in this browser. Install it, or sign with a key outside a wallet
            below.
          </p>
        ) : null}
      </form>

      <div ref={errorRef} tabIndex={-1} role="alert" className="form-error" hidden={!error}>
        {error}
      </div>

      <details className="disclosure">
        <summary>Sign with a key outside a wallet</summary>
        <div className="stack-md disclosure-body">
          <p className="prose meta">
            For console keys kept in a key manager or HSM. Lock-In gives you a message to sign with
            Ed25519, and you paste back the base64 signature. The message expires in five minutes.
          </p>
          <div className="field">
            <label htmlFor={keyFieldId} className="field-label">
              Console public key
            </label>
            <input
              id={keyFieldId}
              className="input mono"
              autoCapitalize="none"
              spellCheck={false}
              value={manualKey}
              onChange={(event) => setManualKey(event.target.value)}
              disabled={manualChallenge !== null}
            />
          </div>
          {manualChallenge === null ? (
            <div className="btn-row">
              <button type="button" className="btn btn-secondary" onClick={startManual} disabled={busy}>
                Get the message to sign
              </button>
            </div>
          ) : (
            <>
              <CodeBlock label="Message to sign" code={manualChallenge.message} copyable />
              <div className="field">
                <label htmlFor={sigFieldId} className="field-label">
                  Signature (base64)
                </label>
                <textarea
                  id={sigFieldId}
                  className="input mono"
                  rows={3}
                  spellCheck={false}
                  value={manualSignature}
                  onChange={(event) => setManualSignature(event.target.value)}
                />
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn-secondary" onClick={finishManual} disabled={busy}>
                  Finish sign-in
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => {
                    setManualChallenge(null);
                    setManualSignature("");
                  }}
                >
                  Start over
                </button>
              </div>
            </>
          )}
        </div>
      </details>

      <p className="meta">
        No console key yet? Ask the Lock-In team to register one for your issuer. See{" "}
        <Link href="/docs#quickstart">the integration guide</Link> for how results are sent.
      </p>
    </div>
  );
}
