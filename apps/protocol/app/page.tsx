import Link from "next/link";
import { EVIDENCE, PROGRAM_ID, explorerAddress, repoDoc, shortAddress } from "../lib/site";

// The flow has exactly three stages in the program, so the homepage shows three, as ledger rows.
const FLOW = [
  {
    title: "Set commitment terms",
    body: "You publish a policy before anyone joins: the deposit, the deduction for not passing, the deadline, and how long review and appeals may take.",
    rules: [
      "Terms are written to a policy account and cannot be edited after it is created.",
      "In current (v2) policies, a protocol-wide cap keeps the deduction below the full deposit.",
      "In v2 policies, operator, verifier, appeal reviewer, and reserve must be four different addresses.",
    ],
  },
  {
    title: "Verify a result",
    body: "Your reviewer, or your platform through a signed result, records whether each learner passed. A learner who disagrees can appeal to a different reviewer.",
    rules: [
      "A pass needs work received before the deadline.",
      "A fail stays provisional until the appeal window closes or an appeal is decided.",
      "If review or appeal review runs late, anyone can cancel the commitment and the learner gets the full deposit back.",
    ],
  },
  {
    title: "Settle",
    body: "Once a result is final, the program sends the refund to the learner and any deduction to the destination fixed in the policy.",
    rules: [
      "Anyone can submit settlement, so a learner can claim when your relay is offline.",
      "Transfers and the settled state are written in one transaction.",
      "A settled commitment rejects every later settlement attempt.",
    ],
  },
] as const;

export default function ProtocolHome() {
  return (
    <>
      <section className="panel panel-hero" aria-labelledby="home-title">
        <div className="wide stack-lg">
          <h1 id="home-title" className="display">
            Study commitments that settle by the rules you publish first
          </h1>
          <p className="lead">
            Lock-In holds each learner&apos;s deposit in a Solana escrow, records a verified
            result, and returns or deducts funds exactly as your policy says. Organizers set the
            terms, and the program enforces them. The pilot runs on Solana Devnet with Test USDC.
          </p>
          <div className="btn-row">
            <Link href="/console/sign-up" className="btn btn-primary">
              Request partner access
            </Link>
            <Link href="/docs" className="btn btn-secondary">
              Read the integration guide
            </Link>
            <Link href="/showcase" className="btn btn-secondary">
              See Lock-In Learn
            </Link>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="flow-title">
        <div className="wide stack-lg">
          <div className="stack-sm">
            <h2 id="flow-title" className="h2">
              How a commitment runs
            </h2>
            <p className="prose meta">
              Each stage lists what the program checks on-chain, not what we promise.
            </p>
          </div>
          <ol className="flow">
            {FLOW.map((step, index) => (
              <li key={step.title} className="flow-step">
                <span className="flow-num" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="stack-sm">
                  <h3 className="h3">
                    <span className="sr-only">Step {index + 1}: </span>
                    {step.title}
                  </h3>
                  <p>{step.body}</p>
                </div>
                <ul className="flow-rules">
                  {step.rules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="panel" aria-labelledby="evidence-title">
        <div className="wide stack-lg">
          <div className="stack-sm">
            <h2 id="evidence-title" className="h2">
              What has run on Devnet
            </h2>
            <p className="prose meta">
              Internal test runs with Test USDC on program{" "}
              <a href={explorerAddress(PROGRAM_ID)} className="mono">
                {shortAddress(PROGRAM_ID)}
              </a>
              . Each row links to its transactions and runbook.
            </p>
          </div>
          <table className="evidence">
            <thead>
              <tr>
                <th scope="col">Run</th>
                <th scope="col">What it showed</th>
                <th scope="col">Sources</th>
              </tr>
            </thead>
            <tbody>
              {EVIDENCE.map((run) => (
                <tr key={run.id}>
                  <th scope="row" className="stack-xs">
                    <span className="h3">{run.title}</span>
                    <span className="meta when">
                      <time dateTime={run.date}>{run.dateLabel}</time> · Devnet
                    </span>
                  </th>
                  <td>{run.proved}</td>
                  <td>
                    <ul className="link-list">
                      <li>
                        <a href={explorerAddress(run.account.address)}>
                          {run.account.label} <span className="mono">{shortAddress(run.account.address)}</span>
                        </a>
                      </li>
                      <li>
                        <a href={repoDoc(run.doc)}>Evidence and runbook</a>
                      </li>
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-labelledby="learn-title">
        <div className="wide split">
          <div className="stack-sm">
            <h2 id="learn-title" className="h2">
              Lock-In Learn is the first app on the protocol
            </h2>
            <p className="prose">
              Learners lock a Test USDC deposit, take the Solana Foundations course, and get their
              deposit back when their work passes review.
            </p>
          </div>
          <div className="btn-row">
            <Link href="/showcase" className="btn btn-secondary">
              Open the showcase
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
