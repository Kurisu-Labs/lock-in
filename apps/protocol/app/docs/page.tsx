import type { Metadata } from "next";
import { CodeBlock } from "../_components/code-block";
import { REPO_URL, repoDoc } from "../../lib/site";

export const metadata: Metadata = {
	title: "Integration guide",
	description:
		"How a platform sends signed learner results to Lock-In, with a repo-local quickstart and the response contract.",
};

const SECTIONS = [
	{ id: "overview", label: "Overview" },
	{ id: "lifecycle", label: "Commitment lifecycle" },
	{ id: "quickstart", label: "Quickstart" },
	{ id: "signed-results", label: "Signed results" },
	{ id: "responses", label: "Responses and retries" },
	{ id: "reference", label: "Reference" },
] as const;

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
		meaning:
			"Work did not pass. The deposit stays locked while the appeal window is open.",
	},
	{
		state: "APPEALED",
		meaning: "A different reviewer is deciding the appeal.",
	},
	{
		state: "FINAL",
		meaning:
			"The outcome is PASS, FAIL, or CANCELLED, and the refund and deduction are fixed.",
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
		status: "401 INVALID_ATTESTATION_SIGNATURE",
		meaning: "The signature does not match your registered key.",
		retry: "Fix the key or the signed bytes.",
	},
	{
		status: "403 ISSUER_NOT_REGISTERED or ISSUER_REVOKED",
		meaning: "Lock-In does not accept results from this issuer.",
		retry: "Ask the Lock-In operators to register or restore the issuer.",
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
		meaning:
			"Expired, wrong cluster or policy, or a PASS evaluated after cutoff.",
		retry: "Issue a fresh result only if the scope is correct.",
	},
	{
		status: "503 TEMPORARILY_UNAVAILABLE",
		meaning: "RPC, database, or verifier outage.",
		retry: "Retry with the same decisionId and signature.",
	},
] as const;

function AlertIcon() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			aria-hidden="true"
		>
			<path d="M12 3 2 20h20L12 3Z" />
			<path d="M12 10v4M12 17h.01" />
		</svg>
	);
}

function InfoIcon() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="9" />
			<path d="M12 11v5M12 8h.01" />
		</svg>
	);
}

export default function DocsPage() {
	return (
		<>
			<section className="panel panel-hero" aria-labelledby="docs-title">
				<div className="docs-layout">
					<span className="docs-hero-spacer" aria-hidden="true" />
					<div className="stack-md">
						<h1 id="docs-title" className="page-title">
							Integration guide
						</h1>
						<p className="lead">
							Send a signed pass or fail for a learner&apos;s commitment, and
							Lock-In records it through the same review path its own reviewers
							use. This is a Devnet prototype.
						</p>
					</div>
				</div>
			</section>

			<div className="panel">
				<div className="docs-layout">
					<nav className="toc" aria-label="On this page">
						<span className="label">On this page</span>
						<ol>
							{SECTIONS.map((section) => (
								<li key={section.id}>
									<a href={`#${section.id}`}>{section.label}</a>
								</li>
							))}
						</ol>
					</nav>

					<article className="stack-xl">
						<section
							id="overview"
							className="doc-section stack-md"
							aria-labelledby="overview-h"
						>
							<h2 id="overview-h" className="h2">
								Overview
							</h2>
							<p className="prose">
								An organizer publishes commitment terms. A learner locks a
								deposit against those terms. A verifier records whether the
								learner passed, and the program settles the deposit by the
								terms. Your platform can act as the verifier by sending signed
								results.
							</p>
							<ul className="prose">
								<li>
									<strong>Runs today:</strong> the escrow program, settlement,
									and appeals on Solana Devnet, used by Lock-In Learn.
								</li>
								<li>
									<strong>Runs in the repo:</strong> the signed-result format,
									the TypeScript client, and the verifier, in an in-memory
									simulation.
								</li>
								<li>
									<strong>Not live yet:</strong> sending signed results to a
									deployed environment.
								</li>
							</ul>
							<div className="callout callout-warn" role="note">
								<AlertIcon />
								<p>
									The deployed endpoint{" "}
									<code>POST /v1/internal/b2b/attestations</code> returns{" "}
									<code>503</code> until the verifier worker can execute its
									decisions on-chain. Use the quickstart below to try the full
									flow locally.
								</p>
							</div>
						</section>

						<section
							id="lifecycle"
							className="doc-section stack-md"
							aria-labelledby="lifecycle-h"
						>
							<h2 id="lifecycle-h" className="h2">
								Commitment lifecycle
							</h2>
							<p className="prose">
								Every commitment moves through these states. Actions before a
								deadline must happen strictly before it; timeouts and unappealed
								fails can be finalized at or after it.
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
										{STATES.map((row) => (
											<tr key={row.state}>
												<td>
													<code>{row.state}</code>
												</td>
												<td>{row.meaning}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</section>

						<section
							id="quickstart"
							className="doc-section stack-md"
							aria-labelledby="quickstart-h"
						>
							<h2 id="quickstart-h" className="h2">
								Quickstart
							</h2>
							<p className="prose">
								This runs a simulated partner against the real verifier code, in
								memory. Nothing is sent to Devnet and no wallet is needed. You
								need Node.js 24 and npm 11.
							</p>
							<CodeBlock label="Terminal" code={QUICKSTART} copyable />
							<p className="prose">
								The demo signs results with a test key, sends them through the
								TypeScript client, and prints how the verifier answered each
								one:
							</p>
							<CodeBlock label="Example output" code={DEMO_OUTPUT} />
							<div className="callout callout-info" role="note">
								<InfoIcon />
								<p>
									The client lives at <code>apps/web/lib/b2b/sdk.ts</code> and
									is not published as a package yet. It signs, checks a result
									locally, and retries a <code>503</code> with the same
									decisionId.
								</p>
							</div>
						</section>

						<section
							id="signed-results"
							className="doc-section stack-md"
							aria-labelledby="signed-h"
						>
							<h2 id="signed-h" className="h2">
								Signed results
							</h2>
							<p className="prose">
								Each request carries an <code>attestation</code> object and an
								Ed25519 <code>signature</code> in standard Base64. Lock-In
								checks these fields against its issuer registry and the
								commitment on-chain:
							</p>
							<div className="table-wrap">
								<table className="ref-table">
									<thead>
										<tr>
											<th scope="col">Field</th>
											<th scope="col">Rule</th>
										</tr>
									</thead>
									<tbody>
										{FIELDS.map((row) => (
											<tr key={row.field}>
												<td>
													<code>{row.field}</code>
												</td>
												<td>{row.rule}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
							<p className="prose">
								Sign these exact lines, joined by a single line feed with no
								trailing newline, in UTF-8:
							</p>
							<CodeBlock label="Signed bytes" code={CANONICAL} />
						</section>

						<section
							id="responses"
							className="doc-section stack-md"
							aria-labelledby="responses-h"
						>
							<h2 id="responses-h" className="h2">
								Responses and retries
							</h2>
							<p className="prose">
								A rejected result never creates a decision. Only a{" "}
								<code>503</code> is safe to retry as is.
							</p>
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
										{RESPONSES.map((row) => (
											<tr key={row.status}>
												<td>
													<code>{row.status}</code>
												</td>
												<td>{row.meaning}</td>
												<td>{row.retry}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</section>

						<section
							id="reference"
							className="doc-section stack-md"
							aria-labelledby="reference-h"
						>
							<h2 id="reference-h" className="h2">
								Reference
							</h2>
							<ul className="prose">
								<li>
									<a
										href={repoDoc(
											"docs/lock-in-b4-01-b2b-attestation-contract.md",
										)}
									>
										Signed attestation contract
									</a>
									: validation order, replay rules, and issuer revocation.
								</li>
								<li>
									<a
										href={repoDoc(
											"docs/lock-in-b4-03-b2b-integrator-guide-and-phase-c-notes.md",
										)}
									>
										Internal integrator guide
									</a>
									: client usage and what remains before a partner pilot.
								</li>
								<li>
									<a href={repoDoc("contracts/lock-in-phase-a.openapi.yaml")}>
										OpenAPI contract
									</a>
									: request and response schemas, including the learner API.
								</li>
								<li>
									<a href={repoDoc("contracts/anchor/lock_in.json")}>
										Program IDL
									</a>
									: accounts and instructions of the escrow program.
								</li>
							</ul>
						</section>
					</article>
				</div>
			</div>
		</>
	);
}
