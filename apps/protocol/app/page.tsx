import Link from "next/link";
import type { ReactNode } from "react";
import { InfoTip } from "./_components/info-tip";
import { CheckIcon, LockIcon, ScaleIcon, UnlockIcon } from "./_components/icons";
import { EVIDENCE, PROGRAM_ID, explorerAddress, repoDoc, shortAddress } from "../lib/site";

// The program has exactly three stages, so the homepage shows three.
const FLOW: readonly {
  title: string;
  icon: ReactNode;
  tint: string;
  body: string;
  rules: readonly string[];
}[] = [
  {
    title: "Set commitment terms",
    icon: <LockIcon />,
    tint: "tint-butter",
    body: "You publish a policy before anyone joins: the deposit, the deduction for not passing, the deadline, and how long review and appeals may take.",
    rules: [
      "Terms are written to a policy account and cannot be edited after it is created.",
      "In current (v2) policies, a protocol-wide cap keeps the deduction below the full deposit.",
      "In v2 policies, operator, verifier, appeal reviewer, and reserve must be four different addresses.",
    ],
  },
  {
    title: "Verify a result",
    icon: <ScaleIcon />,
    tint: "tint-lilac",
    body: "Your reviewer, or your platform through a signed result, records whether each learner passed. A learner who disagrees can appeal to a different reviewer.",
    rules: [
      "A pass needs work received before the deadline.",
      "A fail stays provisional until the appeal window closes or an appeal is decided.",
      "If review or appeal review runs late, anyone can cancel the commitment and the learner gets the full deposit back.",
    ],
  },
  {
    title: "Settle",
    icon: <UnlockIcon />,
    tint: "tint-mint",
    body: "Once a result is final, the program sends the refund to the learner and any deduction to the destination fixed in the policy.",
    rules: [
      "Anyone can submit settlement, so a learner can claim when your relay is offline.",
      "Transfers and the settled state are written in one transaction.",
      "A settled commitment rejects every later settlement attempt.",
    ],
  },
];

const GUARANTEES = [
  { text: "Terms are fixed before anyone joins", tint: "tint-butter", icon: <LockIcon /> },
  { text: "Fails can be appealed to a second reviewer", tint: "tint-lilac", icon: <ScaleIcon /> },
  { text: "Late reviews refund the learner in full", tint: "tint-mint", icon: <UnlockIcon /> },
] as const;

export default function ProtocolHome() {
  return (
    <>
      <section className="panel panel-hero" aria-labelledby="home-title">
        <div className="hero-grid">
          <div className="stack-lg">
            <h1 id="home-title" className="display">
              Study commitments that settle by your rules
            </h1>
            <p className="lead">
              Learners lock a deposit in a Solana escrow. The program returns or deducts it exactly
              as your policy says.
            </p>
            <div className="btn-row">
              <Link href="/docs" className="btn btn-primary">
                Read the integration guide
              </Link>
              <Link href="/showcase" className="btn btn-secondary">
                See Lock-In Learn
              </Link>
            </div>
          </div>
          <ul className="guarantee-card" aria-label="What the program guarantees">
            {GUARANTEES.map((item) => (
              <li key={item.text} className="guarantee-row">
                <span className={`icon-chip ${item.tint}`} aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.text}</span>
                <CheckIcon className="guarantee-check" />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="stack-md" aria-labelledby="flow-title">
        <h2 id="flow-title" className="h2">
          How a commitment runs
        </h2>
        <ol className="stage-grid">
          {FLOW.map((step, index) => (
            <li key={step.title} className="stage-card">
              <span className={`icon-chip ${step.tint}`} aria-hidden="true">
                {step.icon}
              </span>
              <h3 className="h3 stage-title">
                <span className="mono stage-num">{String(index + 1).padStart(2, "0")}</span>
                {step.title}
                <InfoTip label={`${step.title} rules`}>
                  <span className="stack-xs" style={{ display: "block" }}>
                    {step.rules.map((rule) => (
                      <span key={rule} style={{ display: "block" }}>
                        {rule}
                      </span>
                    ))}
                  </span>
                </InfoTip>
              </h3>
              <p className="meta">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel" aria-labelledby="evidence-title">
        <div className="stack-lg">
          <div className="stack-sm">
            <h2 id="evidence-title" className="h2">
              What has run on Devnet
              <InfoTip label="Devnet runs">
                Internal test runs with Test USDC on program {shortAddress(PROGRAM_ID)}. Each row
                links to its transactions and runbook.
              </InfoTip>
            </h2>
            <p className="meta">
              Program{" "}
              <a href={explorerAddress(PROGRAM_ID)} className="mono">
                {shortAddress(PROGRAM_ID)}
              </a>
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

      <section className="panel panel-hero tint-mint" aria-labelledby="learn-title">
        <div className="split">
          <h2 id="learn-title" className="h2">
            Lock-In Learn is the first app on the protocol
          </h2>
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
