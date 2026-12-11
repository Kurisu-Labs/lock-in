"use client";

import Link from "next/link";
import { type FormEvent, useId, useState } from "react";
import { consoleApi } from "../../../../lib/console-api";
import { KEYGEN_CLI, buildSdkSnippet } from "../../../../lib/site";
import { CheckIcon } from "../../../_components/icons";
import { CodeBlock } from "../../../_components/code-block";
import { useConsoleSession, useSignInRedirect } from "../../_components/console-session";

export function SetupView() {
  const { partner, setPartner, refreshPartner } = useConsoleSession();
  const redirectToSignIn = useSignInRedirect();

  const keyFieldId = useId();
  const cohortFieldId = useId();
  const courseFieldId = useId();
  const versionFieldId = useId();

  const setup = partner.setup ?? {
    hasSigningKey: false,
    signingPublicKey: null,
    hasApiKey: false,
    apiKeyPrefix: null,
    hasPolicy: partner.cohortAddresses.length > 0 && partner.courseIds.length > 0,
    isComplete: false,
  };

  const completedSteps =
    (setup.hasSigningKey && setup.hasApiKey ? 1 : 0) +
    (setup.hasPolicy ? 1 : 0) +
    (setup.isComplete ? 1 : 0);

  const [signingKey, setSigningKey] = useState(setup.signingPublicKey ?? "");
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySaved, setKeySaved] = useState(false);

  const [rotatingApiKey, setRotatingApiKey] = useState(false);
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);

  const [cohortAddress, setCohortAddress] = useState(partner.cohortAddresses[0] ?? "");
  const [courseId, setCourseId] = useState(partner.courseIds[0] ?? "");
  const [policyVersion, setPolicyVersion] = useState<"v1" | "v2">("v2");
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [policySaved, setPolicySaved] = useState(false);

  async function handleSaveSigningKey(event: FormEvent) {
    event.preventDefault();
    setKeyError(null);
    setKeySaved(false);
    const trimmed = signingKey.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
      setKeyError("Enter a valid Base58 Ed25519 public key (32 to 44 characters).");
      return;
    }
    setSavingKey(true);
    const res = await consoleApi.updateSigningKey(trimmed);
    setSavingKey(false);
    if (res.kind === "unauthenticated") {
      redirectToSignIn();
      return;
    }
    if (res.kind !== "ok") {
      setKeyError(res.kind === "error" ? res.message : "Could not save signing key.");
      return;
    }
    setPartner(res.data);
    setKeySaved(true);
  }

  async function handleRotateApiKey() {
    setApiKeyError(null);
    setRotatingApiKey(true);
    const res = await consoleApi.rotateApiKey();
    setRotatingApiKey(false);
    if (res.kind === "unauthenticated") {
      redirectToSignIn();
      return;
    }
    if (res.kind !== "ok") {
      setApiKeyError(res.kind === "error" ? res.message : "Could not generate an API key.");
      return;
    }
    setNewApiKey(res.data.apiKey);
    await refreshPartner();
  }

  async function handleSavePolicy(event: FormEvent) {
    event.preventDefault();
    setPolicyError(null);
    setPolicySaved(false);
    const trimmedCohort = cohortAddress.trim();
    const trimmedCourse = courseId.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmedCohort)) {
      setPolicyError("Enter a valid Solana Devnet cohort policy address (Base58).");
      return;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmedCourse)) {
      setPolicyError("Enter a valid course UUID.");
      return;
    }
    setSavingPolicy(true);
    const res = await consoleApi.updatePolicyScope({
      cohortAddress: trimmedCohort,
      courseId: trimmedCourse,
      policyVersion,
    });
    setSavingPolicy(false);
    if (res.kind === "unauthenticated") {
      redirectToSignIn();
      return;
    }
    if (res.kind !== "ok") {
      setPolicyError(res.kind === "error" ? res.message : "Could not save commitment policy.");
      return;
    }
    setPartner(res.data);
    setPolicySaved(true);
  }

  const sdkSnippet = buildSdkSnippet({
    issuerId: partner.issuerId,
    organization: partner.label,
    cohortAddress: cohortAddress || "<COHORT_POLICY_ADDRESS>",
    courseId: courseId || "<COURSE_UUID>",
    policyVersion,
  });

  return (
    <div className="stack-lg">
      <section className="workspace-page stack-md" aria-labelledby="setup-title">
        <div className="stack-xs">
          <h1 id="setup-title" className="page-title">
            Set up {partner.label}
          </h1>
          <p className="meta">
            {completedSteps} of 3 steps ready · Issuer ID{" "}
            <span className="mono">{partner.issuerId}</span>
          </p>
        </div>
        {setup.isComplete ? (
          <div className="done-band tint-mint" role="status">
            <span className="icon-chip" aria-hidden="true">
              <CheckIcon />
            </span>
            <span>
              <strong>Setup complete.</strong> Send signed results from your backend.
            </span>
            <Link href="/console" className="btn btn-secondary btn-small done-band-action">
              Go to Results
            </Link>
          </div>
        ) : null}
      </section>

      <ol className="setup-steps">
        <li
          className="setup-step"
          data-ready={setup.hasSigningKey && setup.hasApiKey ? "true" : undefined}
        >
          <span className="step-num" aria-hidden="true">
            {setup.hasSigningKey && setup.hasApiKey ? <CheckIcon /> : "1"}
          </span>
          <section className="setup-step-body" aria-labelledby="step-1-title">
            <div className="narrow stack-md">
              <div className="stack-sm">
                <h2 id="step-1-title" className="h3">
                  Signing key and API key
                </h2>
                <p className="meta">
                  Register the Ed25519 public key your backend uses to sign completion attestations,
                  and generate an API key for authenticating requests to Lock-In.
                </p>
              </div>

              <form className="stack-md" onSubmit={handleSaveSigningKey} noValidate>
                <div className="field">
                  <label htmlFor={keyFieldId} className="field-label">
                    Ed25519 signing public key (Base58)
                  </label>
                  <input
                    id={keyFieldId}
                    className="input mono"
                    type="text"
                    spellCheck={false}
                    value={signingKey}
                    onChange={(event) => setSigningKey(event.target.value)}
                    placeholder="EbBrdQnMBhN8n7b9fG5zjQCqHUZDGmxkoZCmm5xv5N6e"
                    disabled={savingKey}
                  />
                </div>
                <details className="details-box">
                  <summary className="details-summary">How to generate a signing key</summary>
                  <div className="details-body">
                    <div className="stack-sm">
                      <CodeBlock label="Solana CLI" code={KEYGEN_CLI} copyable />
                      <p className="meta">
                        Paste only the public key here. Keep the secret key on your backend.{" "}
                        <Link href="/docs#keygen">Node.js and SDK loading</Link>
                      </p>
                    </div>
                  </div>
                </details>
                <div className="btn-row">
                  <button type="submit" className="btn btn-primary" disabled={savingKey}>
                    {savingKey ? "Saving key…" : "Save signing key"}
                  </button>
                </div>
                {keySaved ? (
                  <p className="meta" role="status">
                    Signing public key saved.
                  </p>
                ) : null}
                {keyError ? (
                  <div className="form-error" role="alert">
                    {keyError}
                  </div>
                ) : null}
              </form>

              <hr />

              <div className="stack-sm">
                <p className="field-label">Organization API key</p>
                <p className="meta">
                  {setup.hasApiKey
                    ? `Active key prefix: ${setup.apiKeyPrefix ?? "configured"}. Rotating replaces the previous key immediately.`
                    : "Generate your organization API key. The full key is shown once."}
                </p>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleRotateApiKey}
                    disabled={rotatingApiKey}
                  >
                    {rotatingApiKey
                      ? "Generating…"
                      : setup.hasApiKey
                        ? "Rotate API key"
                        : "Generate API key"}
                  </button>
                </div>
                {apiKeyError ? (
                  <div className="form-error" role="alert">
                    {apiKeyError}
                  </div>
                ) : null}
                {newApiKey ? (
                  <ApiKeyDialog apiKey={newApiKey} onDone={() => setNewApiKey(null)} />
                ) : null}
              </div>
            </div>
          </section>
        </li>

        <li className="setup-step" data-ready={setup.hasPolicy ? "true" : undefined}>
          <span className="step-num" aria-hidden="true">
            {setup.hasPolicy ? <CheckIcon /> : "2"}
          </span>
          <section className="setup-step-body" aria-labelledby="step-2-title">
            <div className="narrow stack-md">
              <div className="stack-sm">
                <h2 id="step-2-title" className="h3">
                  Bind your Devnet commitment policy
                </h2>
                <p className="meta">
                  Link the Solana Devnet cohort policy PDA and course UUID that belong to your own
                  program. Lock-In only accepts attestations scoped to policies bound here.
                </p>
              </div>

              <form className="stack-md" onSubmit={handleSavePolicy} noValidate>
                <div className="field">
                  <label htmlFor={cohortFieldId} className="field-label">
                    Cohort policy address (Devnet PDA)
                  </label>
                  <input
                    id={cohortFieldId}
                    className="input mono"
                    type="text"
                    spellCheck={false}
                    value={cohortAddress}
                    onChange={(event) => setCohortAddress(event.target.value)}
                    placeholder="ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1"
                    disabled={savingPolicy}
                  />
                </div>

                <div className="field">
                  <label htmlFor={courseFieldId} className="field-label">
                    Course ID (UUID)
                  </label>
                  <input
                    id={courseFieldId}
                    className="input mono"
                    type="text"
                    spellCheck={false}
                    value={courseId}
                    onChange={(event) => setCourseId(event.target.value)}
                    placeholder="9e3e183e-c378-47c5-a189-24a546c2ebd1"
                    disabled={savingPolicy}
                  />
                </div>

                <div className="field">
                  <label htmlFor={versionFieldId} className="field-label">
                    Policy version
                  </label>
                  <select
                    id={versionFieldId}
                    className="input"
                    value={policyVersion}
                    onChange={(event) =>
                      setPolicyVersion(event.target.value === "v1" ? "v1" : "v2")
                    }
                    disabled={savingPolicy}
                  >
                    <option value="v2">v2 (recommended)</option>
                    <option value="v1">v1 (legacy)</option>
                  </select>
                </div>

                <div className="btn-row">
                  <button type="submit" className="btn btn-primary" disabled={savingPolicy}>
                    {savingPolicy ? "Saving policy…" : "Bind commitment policy"}
                  </button>
                </div>
                {policySaved ? (
                  <p className="meta" role="status">
                    Commitment policy bound to {partner.label}.
                  </p>
                ) : null}
                {policyError ? (
                  <div className="form-error" role="alert">
                    {policyError}
                  </div>
                ) : null}
              </form>

              {partner.cohortAddresses.length > 0 ? (
                <div className="stack-sm">
                  <p className="field-label">Currently bound Devnet policies</p>
                  <ul className="meta mono">
                    {partner.cohortAddresses.map((addr) => (
                      <li key={addr}>{addr}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>
        </li>

        <li className="setup-step" data-ready={setup.isComplete ? "true" : undefined}>
          <span className="step-num" aria-hidden="true">
            {setup.isComplete ? <CheckIcon /> : "3"}
          </span>
          <section className="setup-step-body" aria-labelledby="step-3-title">
            <div className="stack-md">
              <div className="stack-sm">
                <h2 id="step-3-title" className="h3">
                  Connect your backend with the Lock-In SDK
                </h2>
                <p className="meta">
                  Use this snippet with your organization&apos;s Ed25519 private key and API key to
                  send signed learner outcomes to Lock-In.
                </p>
              </div>
              <CodeBlock label="TypeScript SDK example" code={sdkSnippet} copyable />
              <div className="btn-row">
                <Link href="/console" className="btn btn-primary">
                  Go to Results
                </Link>
                <Link href="/docs" className="btn btn-secondary">
                  Full integration docs
                </Link>
              </div>
            </div>
          </section>
        </li>
      </ol>
    </div>
  );
}

function ApiKeyDialog({ apiKey, onDone }: { apiKey: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const checkId = useId();
  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={`${checkId}-title`}>
        <h2 id={`${checkId}-title`} className="h3">
          Save your API key
        </h2>
        <p className="meta">Store it in your backend secrets. Lock-In will not show it again.</p>
        <CodeBlock label="API key" code={apiKey} copyable />
        <label className="check-row" htmlFor={checkId}>
          <input
            id={checkId}
            type="checkbox"
            checked={saved}
            onChange={(e) => setSaved(e.target.checked)}
          />
          I saved this key
        </label>
        <div className="btn-row">
          <button type="button" className="btn btn-primary" disabled={!saved} onClick={onDone}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
