import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  CURL_SNIPPET,
  KEYGEN_CLI,
  KEYGEN_LOAD,
  KEYGEN_NODE,
  REPO_URL,
  buildSdkSnippet,
  repoDoc,
} from "../../lib/site";
import { CodeBlock } from "../_components/code-block";
import {
  BookIcon,
  ChecklistIcon,
  ClipboardIcon,
  KeyIcon,
  RouteIcon,
  ScaleIcon,
  SendIcon,
  SlidersIcon,
  UserPlusIcon,
} from "../_components/icons";

export const metadata: Metadata = {
  title: "Integration guide",
  description:
    "How a learning platform sends signed learner results to Lock-In: account, keys, policy, and the response contract.",
};

const SECTIONS: readonly { id: string; label: string; icon: ReactNode }[] = [
  {
    id: "start",
    label: "Quick start",
    icon: <RouteIcon width={16} height={16} />,
  },
  {
    id: "lifecycle",
    label: "How a commitment moves",
    icon: <ScaleIcon width={16} height={16} />,
  },
  {
    id: "auth",
    label: "Authenticate",
    icon: <KeyIcon width={16} height={16} />,
  },
  {
    id: "send",
    label: "Send a result",
    icon: <SendIcon width={16} height={16} />,
  },
  {
    id: "fields",
    label: "Signed fields",
    icon: <ClipboardIcon width={16} height={16} />,
  },
  {
    id: "responses",
    label: "Responses and retries",
    icon: <ChecklistIcon width={16} height={16} />,
  },
  {
    id: "track",
    label: "Track results",
    icon: <SlidersIcon width={16} height={16} />,
  },
  {
    id: "demo",
    label: "Local demo",
    icon: <BookIcon width={16} height={16} />,
  },
];

const START = [
  {
    icon: <UserPlusIcon />,
    tint: "tint-sky",
    title: "Create a partner account",
    line: "The Lock-In team approves each organization.",
    href: "/console/sign-up",
    cta: "Request access",
  },
  {
    icon: <KeyIcon />,
    tint: "tint-butter",
    title: "Add keys and a policy",
    line: "Signing key, API key, and the Devnet policy you send for.",
    href: "/console/sign-in?next=%2Fconsole%2Fsetup",
    cta: "Sign in to set up",
  },
  {
    icon: <SendIcon />,
    tint: "tint-mint",
    title: "Send a signed result",
    line: "One SDK call per learner decision.",
    href: "#send",
    cta: "See the code",
  },
] as const;

const SDK_EXAMPLE = buildSdkSnippet({
  issuerId: "your-issuer-id",
  organization: "your platform",
  cohortAddress: "<COHORT_POLICY_ADDRESS>",
  courseId: "<COURSE_UUID>",
  policyVersion: "v2",
});

const QUICKSTART = `git clone ${REPO_URL}.git
cd lock-in
npm ci
npm run demo:b2b`;

// Output of the in-memory demo on the repository's main branch. Decision IDs change on every run.
const DEMO_OUTPUT = `Lock-In B2B Integrator Demo (issuer: partner-solana-guild-devnet)

1. Valid signed PASS: HTTP 201 -> ACCEPTED (RECORD_PASS, CONFIRMED)
2. Identical replay: HTTP 200 -> REPLAYED (RECORD_PASS, CONFIRMED)
3. Transient 503 auto-retry: HTTP 201 -> ACCEPTED (RECORD_PROVISIONAL_FAIL, CONFIRMED) (attempts=2)
4. Tampered signature: HTTP 401 -> REJECTED (INVALID_ATTESTATION_SIGNATURE)
5. Revoked issuer: HTTP 403 -> REJECTED (ISSUER_REVOKED)
6. Conflicting replay: HTTP 409 -> REJECTED (ATTESTATION_CONFLICT)
7. Policy mismatch: HTTP 422 -> REJECTED (POLICY_MISMATCH)

Summary: 2 recorded attestations, 2 confirmed verifier decisions.`;

const CANONICAL = `lock-in.b2b.attestation.v1
version:1
cluster:<cluster>
issuerId:<issuerId>
decisionId:<decisionId>
commitmentAddress:<commitmentAddress>
learnerWallet:<learnerWallet>
cohortAddress:<cohortAddress>
cohortId:<cohortId>
courseId:<courseId>
policyVersion:<policyVersion>
rubricVersion:<rubricVersion>
outcome:<outcome>
reason:<reason>
evaluatedAt:<evaluatedAt>
issuedAt:<issuedAt>
expiresAt:<expiresAt>`;

const STATES = [
  {
    state: "ACTIVE",
    meaning: "Deposit locked. The learner can submit work until the deadline.",
  },
  {
    state: "PROVISIONAL_FAIL",
    meaning: "Work did not pass. The deposit stays locked while the appeal window is open.",
  },
  {
    state: "APPEALED",
    meaning: "A different reviewer is deciding the appeal.",
  },
  {
    state: "FINAL",
    meaning: "The outcome is PASS, FAIL, or CANCELLED, and the refund and deduction are fixed.",
  },
  {
    state: "SETTLED",
    meaning: "Funds have moved. Any later settlement is rejected.",
  },
] as const;

const FIELDS = [
  {
    field: "issuerId",
    rule: "Your registered issuer ID. Lock-In maps it to your Ed25519 public key and allowed cohorts.",
  },
  {
    field: "decisionId",
    rule: "A UUID you choose once per evaluation. Retries reuse it.",
  },
  {
    field: "commitmentAddress",
    rule: "The learner's commitment account on Solana.",
  },
  {
    field: "learnerWallet, cohortAddress, cohortId",
    rule: "Must match the commitment on-chain.",
  },
  {
    field: "courseId, policyVersion, rubricVersion",
    rule: "Must match the approved course and cohort policy.",
  },
  { field: "outcome", rule: "PASS or PROVISIONAL_FAIL." },
  {
    field: "reason",
    rule: "One line, up to 240 characters. Stored off-chain for the learner and audit.",
  },
  {
    field: "evaluatedAt",
    rule: "When you checked the work. A PASS must be evaluated before the commitment cutoff.",
  },
  {
    field: "issuedAt, expiresAt",
    rule: "RFC 3339 UTC. At most 24 hours apart, and not yet expired when received.",
  },
] as const;

const RESPONSES = [
  {
    status: "201 ACCEPTED",
    meaning: "Verified and recorded once.",
    retry: "Do not retry. Keep the reviewDecisionId.",
  },
  {
    status: "200 REPLAYED",
    meaning: "The same signed result was already recorded.",
    retry: "Treat as success.",
  },
  {
    status: "400 BAD_REQUEST",
    meaning: "A field is missing, malformed, or contains a line break.",
    retry: "Fix the payload.",
  },
  {
    status: "401 UNAUTHENTICATED",
    meaning: "The x-lockin-internal-key header is missing or does not match your organization key.",
    retry: "Use the API key from Console setup. Rotate it there if it leaked.",
  },
  {
    status: "401 INVALID_ATTESTATION_SIGNATURE",
    meaning: "The signature does not match your registered key.",
    retry: "Fix the key or the signed bytes.",
  },
  {
    status: "403 ISSUER_NOT_REGISTERED or ISSUER_REVOKED",
    meaning: "Lock-In does not accept results from this issuer.",
    retry: "Check your Console status. A pending or revoked organization cannot send results.",
  },
  {
    status: "409 ATTESTATION_CONFLICT",
    meaning: "The decisionId was used before with different content.",
    retry: "Never reuse a decisionId for another result.",
  },
  {
    status: "409 COMMITMENT_NOT_ACTIVE or COMMITMENT_ALREADY_DECIDED",
    meaning: "The commitment already has a result or is no longer active.",
    retry: "Read its state; do not retry.",
  },
  {
    status: "422 ATTESTATION_EXPIRED or POLICY_MISMATCH",
    meaning: "Expired, wrong cluster or policy, or a PASS evaluated after cutoff.",
    retry: "Issue a fresh result only if the scope is correct.",
  },
  {
    status: "503 TEMPORARILY_UNAVAILABLE",
    meaning: "RPC, database, or verifier outage.",
    retry: "Retry with the same decisionId and signature.",
  },
] as const;

export default function DocsPage() {
  return (
    <>
      <section className="page-head" aria-labelledby="docs-title">
        <h1 id="docs-title" className="page-title">
          Integration guide
        </h1>
        <p className="lead">From a partner account to a confirmed learner result on Devnet.</p>
      </section>

      <div className="docs-layout">
        <nav className="toc" aria-label="On this page">
          <p className="label">On this page</p>
          <ol>
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>
                  <span className="toc-icon" aria-hidden="true">
                    {section.icon}
                  </span>
                  {section.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article className="docs-article">
          <section id="start" className="doc-section stack-md" aria-labelledby="start-h">
            <h2 id="start-h" className="h2">
              Quick start
            </h2>
            <ol className="start-grid">
              {START.map((step, index) => (
                <li key={step.title} className={`start-card ${step.tint}`}>
                  <span className="icon-chip" aria-hidden="true">
                    {step.icon}
                  </span>
                  <span className="mono meta">Step {index + 1}</span>
                  <h3 className="h3">{step.title}</h3>
                  <p className="meta">{step.line}</p>
                  {step.href.startsWith("#") ? (
                    <a href={step.href} className="btn btn-secondary btn-small start-cta">
                      {step.cta}
                    </a>
                  ) : (
                    <Link href={step.href} className="btn btn-secondary btn-small start-cta">
                      {step.cta}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </section>

          <section id="lifecycle" className="doc-section stack-md" aria-labelledby="lifecycle-h">
            <h2 id="lifecycle-h" className="h2">
              How a commitment moves
            </h2>
            <ol className="state-line" aria-label="Commitment states in order">
              {STATES.map((item) => (
                <li key={item.state}>
                  <span className="state-chip mono">{item.state}</span>
                </li>
              ))}
            </ol>
            <p className="meta">
              A PASS goes from ACTIVE straight to FINAL. A late review or appeal review cancels the
              commitment, and the learner gets the full deposit back.
            </p>
            <div className="table-wrap">
              <table className="ref-table">
                <thead>
                  <tr>
                    <th scope="col">State</th>
                    <th scope="col">Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  {STATES.map((item) => (
                    <tr key={item.state}>
                      <td className="mono">{item.state}</td>
                      <td>{item.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="auth" className="doc-section stack-md" aria-labelledby="auth-h">
            <h2 id="auth-h" className="h2">
              Authenticate
            </h2>
            <ul className="auth-list">
              <li>
                <span className="icon-chip tint-butter" aria-hidden="true">
                  <KeyIcon />
                </span>
                <span>
                  <strong>API key</strong>
                  <span className="meta">
                    Sent as <code>x-lockin-internal-key</code>. Generate or rotate it in Console
                    setup. It is shown once.
                  </span>
                </span>
              </li>
              <li>
                <span className="icon-chip tint-lilac" aria-hidden="true">
                  <ClipboardIcon />
                </span>
                <span>
                  <strong>Ed25519 signature</strong>
                  <span className="meta">
                    Signs every result. Register the public key in Console setup and keep the
                    private key on your server.
                  </span>
                </span>
              </li>
            </ul>
            <div className="stack-sm" id="keygen">
              <h3 className="h3">Generate a signing key</h3>
              <p className="meta">
                Create a keypair just for Lock-In. Paste only the Base58 public key into Console
                setup. Keep the secret key on your backend and never send it to Lock-In.
              </p>
              <CodeBlock label="Solana CLI" code={KEYGEN_CLI} copyable />
              <details className="details-box">
                <summary className="details-summary">Node.js instead of the CLI</summary>
                <div className="details-body">
                  <CodeBlock label="@solana/web3.js" code={KEYGEN_NODE} copyable />
                </div>
              </details>
              <details className="details-box">
                <summary className="details-summary">Load the key into the SDK</summary>
                <div className="details-body">
                  <CodeBlock label="Pass this as privateKey" code={KEYGEN_LOAD} copyable />
                </div>
              </details>
            </div>
          </section>

          <section id="send" className="doc-section stack-md" aria-labelledby="send-h">
            <h2 id="send-h" className="h2">
              Send a result
            </h2>
            <p className="meta">
              The SDK builds the canonical bytes, signs them, sends them, and retries safe failures.
              The client lives at <code>apps/web/lib/b2b/sdk.ts</code>.
            </p>
            <CodeBlock label="TypeScript SDK" code={SDK_EXAMPLE} copyable />
            <CodeBlock
              label="curl, with a payload you signed yourself"
              code={CURL_SNIPPET}
              copyable
            />
          </section>

          <section id="fields" className="doc-section stack-md" aria-labelledby="fields-h">
            <h2 id="fields-h" className="h2">
              Signed fields
            </h2>
            <div className="table-wrap">
              <table className="ref-table">
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {FIELDS.map((item) => (
                    <tr key={item.field}>
                      <td className="mono">{item.field}</td>
                      <td>{item.rule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <details className="details-box">
              <summary className="details-summary">Canonical bytes that get signed</summary>
              <div className="details-body">
                <CodeBlock label="Signed bytes, one field per line" code={CANONICAL} />
              </div>
            </details>
          </section>

          <section id="responses" className="doc-section stack-md" aria-labelledby="responses-h">
            <h2 id="responses-h" className="h2">
              Responses and retries
            </h2>
            <div className="table-wrap">
              <table className="ref-table">
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">Meaning</th>
                    <th scope="col">What to do</th>
                  </tr>
                </thead>
                <tbody>
                  {RESPONSES.map((item) => (
                    <tr key={item.status}>
                      <td>
                        <span
                          className={`tag ${item.status.startsWith("2") ? "tag-ok" : item.status.startsWith("503") ? "tag-warn" : "tag-fail"}`}
                        >
                          <span className="mono">{item.status}</span>
                        </span>
                      </td>
                      <td>{item.meaning}</td>
                      <td>{item.retry}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="track" className="doc-section stack-md" aria-labelledby="track-h">
            <h2 id="track-h" className="h2">
              Track results
            </h2>
            <p className="meta">
              Every result you send appears in the Console with its execution status, the on-chain
              commitment, and where the deposit went. To check one from your server, call{" "}
              <code>
                GET /v1/internal/b2b/attestations/{"{issuerId}"}/{"{decisionId}"}
              </code>{" "}
              with the same API key.
            </p>
            <div className="btn-row">
              <Link href="/console" className="btn btn-secondary btn-small">
                Open Console results
              </Link>
            </div>
          </section>

          <section id="demo" className="doc-section stack-md" aria-labelledby="demo-h">
            <h2 id="demo-h" className="h2">
              Local demo
            </h2>
            <p className="meta">Runs the signed-result flow in memory, with no account or keys.</p>
            <CodeBlock label="Terminal" code={QUICKSTART} copyable />
            <details className="details-box">
              <summary className="details-summary">Example output</summary>
              <div className="details-body">
                <CodeBlock label="Output" code={DEMO_OUTPUT} />
              </div>
            </details>
            <ul className="ref-links">
              <li>
                <a href={repoDoc("docs/lock-in-b4-01-b2b-attestation-contract.md")}>
                  Attestation contract
                </a>
              </li>
              <li>
                <a href={repoDoc("contracts/lock-in-phase-a.openapi.yaml")}>OpenAPI contract</a>
              </li>
              <li>
                <a href={repoDoc("contracts/anchor/lock_in.json")}>Program IDL</a>
              </li>
              <li>
                <a href={REPO_URL}>Source on GitHub</a>
              </li>
            </ul>
          </section>
        </article>
      </div>
    </>
  );
}
