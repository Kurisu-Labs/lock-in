import type { Metadata } from "next";
import Link from "next/link";
import { LEARN_URL } from "../../lib/site";

export const metadata: Metadata = {
  title: "Showcase",
  description: "Apps that run their commitments on the Lock-In protocol.",
};

const LEARN_USES = [
  { label: "Course", value: "Solana Foundations" },
  { label: "Network", value: "Solana Devnet" },
  { label: "Deposit token", value: "Test USDC" },
  { label: "Sign-in", value: "Phantom wallet" },
] as const;

export default function ShowcasePage() {
  return (
    <>
      <section className="panel panel-hero" aria-labelledby="showcase-title">
        <div className="wide stack-md">
          <h1 id="showcase-title" className="page-title">
            Showcase
          </h1>
          <p className="lead">
            Apps that run their learner commitments on the Lock-In protocol. Each entry links to
            the live app and to the Devnet runs behind it.
          </p>
        </div>
      </section>

      <section className="panel" aria-labelledby="learn-title">
        <div className="wide stack-lg">
          <article className="consumer" aria-labelledby="learn-title">
            <div className="stack-md">
              <div className="btn-row">
                <span className="tag tag-info">First consumer</span>
                <span className="tag tag-devnet">Devnet</span>
              </div>
              <h2 id="learn-title" className="h2">
                Lock-In Learn
              </h2>
              <p className="prose">
                A study app built by the Lock-In team. Learners read the rules, lock a refundable
                Test USDC deposit, take the course, and get the deposit back when their work passes
                review. A learner who disagrees with a fail can appeal to a second reviewer.
              </p>
              <p className="prose meta">
                Learn has run fixed-date cohorts, self-paced deadlines with one extension, and a
                paid course with sponsor cashback on Devnet. See the{" "}
                <Link href="/#evidence-title">Devnet runs</Link> for the transactions.
              </p>
              <div className="btn-row">
                <a href={LEARN_URL} className="btn btn-primary">
                  Try Lock-In Learn
                </a>
              </div>
            </div>
            <dl className="kv" aria-label="Lock-In Learn at a glance">
              {LEARN_USES.map((item) => (
                <div key={item.label} className="kv-row">
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          </article>

          <div className="stack-sm">
            <h2 className="h3">Partner apps</h2>
            <p className="prose meta">
              No external partner is live yet. A partner appears here once it confirms the listing
              and its link in writing. To integrate, start with the{" "}
              <Link href="/docs">integration guide</Link>.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
