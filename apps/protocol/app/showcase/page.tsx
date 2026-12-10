import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { EVIDENCE, LEARN_URL, explorerAddress, repoDoc } from "../../lib/site";
import {
  BookIcon,
  CoinsIcon,
  PlusIcon,
  RouteIcon,
  SealIcon,
  WalletIcon,
} from "../_components/icons";
import { InfoTip } from "../_components/info-tip";

export const metadata: Metadata = {
  title: "Showcase",
  description: "Apps built on the Lock-In protocol, and the Devnet runs behind them.",
};

const LEARN_FACTS = [
  { icon: <BookIcon />, label: "Course", value: "Solana Foundations" },
  { icon: <RouteIcon />, label: "Network", value: "Solana Devnet" },
  { icon: <CoinsIcon />, label: "Deposit", value: "Test USDC" },
  { icon: <WalletIcon />, label: "Sign-in", value: "Phantom wallet" },
] as const;

const RUN_TINTS = ["tint-sky", "tint-lilac", "tint-rose", "tint-butter"] as const;

export default function ShowcasePage() {
  return (
    <>
      <section className="page-head" aria-labelledby="showcase-title">
        <h1 id="showcase-title" className="page-title">
          Built on Lock-In
        </h1>
        <p className="lead">The apps running on the protocol, and the Devnet runs that prove it.</p>
      </section>

      <section className="feature" aria-labelledby="learn-title">
        <figure className="screen-frame">
          <Image
            src="/screens/learn-catalog.webp"
            alt="Lock-In Learn's course catalog with course cards showing the deposit, lessons, and duration."
            width={1920}
            height={1000}
            sizes="(max-width: 860px) 100vw, 640px"
          />
        </figure>
        <div className="stack-md">
          <span className="tag tag-devnet">First app · Devnet</span>
          <h2 id="learn-title" className="h2">
            Lock-In Learn
          </h2>
          <p className="lead">A study app where the deposit comes back when your work passes.</p>
          <ul className="fact-list">
            {LEARN_FACTS.map((fact) => (
              <li key={fact.label}>
                <span className="icon-chip" aria-hidden="true">
                  {fact.icon}
                </span>
                <span className="fact-text">
                  <span className="meta">{fact.label}</span>
                  <strong>{fact.value}</strong>
                </span>
              </li>
            ))}
          </ul>
          <div className="btn-row">
            <a href={LEARN_URL} className="btn btn-primary">
              Try Lock-In Learn
            </a>
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="runs-title">
        <h2 id="runs-title" className="h2">
          Devnet runs
        </h2>
        <ul className="run-grid">
          {EVIDENCE.map((run, index) => (
            <li key={run.id} className="run-card">
              <span className={`run-band ${RUN_TINTS[index % RUN_TINTS.length]}`}>
                <SealIcon /> <time dateTime={run.date}>{run.dateLabel}</time> · Devnet
              </span>
              <div className="run-body">
                <h3 className="h3 run-title">
                  {run.title}
                  <InfoTip label={`${run.title} details`}>{run.proved}</InfoTip>
                </h3>
                <p className="meta">{run.summary}</p>
              </div>
              <div className="run-links">
                <a href={explorerAddress(run.account.address)}>Explorer</a>
                <a href={repoDoc(run.doc)}>Runbook</a>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="home-section" aria-labelledby="partners-title">
        <h2 id="partners-title" className="h2">
          Partner apps
        </h2>
        <div className="slot-card">
          <span className="icon-chip" aria-hidden="true">
            <PlusIcon />
          </span>
          <div className="stack-xs">
            <strong>Your app here</strong>
            <span className="meta">
              Partners are listed once they go live and confirm the link.
            </span>
          </div>
          <Link href="/console/sign-up" className="btn btn-secondary">
            Get partner access
          </Link>
        </div>
      </section>
    </>
  );
}
