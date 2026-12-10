import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  EVIDENCE,
  LEARN_URL,
  POLICY_TYPES,
  type PolicyKind,
  PROOF_STATS,
  SDK_PREVIEW,
  repoDoc,
} from "../lib/site";
import { CodeBlock } from "./_components/code-block";
import { CommitmentDemo } from "./_components/home/commitment-demo";
import { FlowCarousel } from "./_components/home/flow-carousel";
import { TypedWord } from "./_components/home/typed-word";
import {
  BookIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  CoinsIcon,
  DashboardIcon,
  LockIcon,
  ScaleIcon,
  SealIcon,
} from "./_components/icons";
import { InfoTip } from "./_components/info-tip";

const POLICY_ICONS: Record<PolicyKind, ReactNode> = {
  cohort: <CalendarIcon />,
  selfPaced: <ClockIcon />,
  hybrid: <CoinsIcon />,
  credential: <SealIcon />,
};

const FLOW = [
  {
    title: "Policy",
    line: "You write the rules once.",
    tint: "tint-butter",
    icon: <LockIcon />,
    rules: "Stored on-chain before anyone joins and cannot be edited later.",
    fragment: <span className="flow-fragment mono">20 Test USDC · 14 days · 50% if missed</span>,
  },
  {
    title: "Result",
    line: "You sign pass or fail.",
    tint: "tint-lilac",
    icon: <ScaleIcon />,
    rules: "A fail stays provisional while the learner can appeal to a different reviewer.",
    fragment: (
      <span className="flow-fragment">
        <span className="tag tag-ok">
          <CheckIcon /> Pass
        </span>
        <span className="mono meta">signed · Ed25519</span>
      </span>
    ),
  },
  {
    title: "Settle",
    line: "The escrow pays out.",
    tint: "tint-mint",
    icon: <CoinsIcon />,
    rules: "Anyone can settle a final result. Late reviews refund the learner in full.",
    fragment: <span className="flow-fragment mono">+20.00 back to learner</span>,
  },
] as const;

const STEPS = [
  { title: "Request access", href: "/console/sign-up" },
  { title: "Register your signing key", href: "/console/sign-in?next=%2Fconsole%2Fsetup" },
  { title: "Send signed results", href: "/docs#send" },
] as const;

export default function ProtocolHome() {
  const evidenceById = new Map(EVIDENCE.map((run) => [run.id, run]));

  return (
    <>
      <section className="home-hero tint-butter" aria-labelledby="home-title">
        <div className="home-hero-copy">
          <h1 id="home-title" className="display home-title" aria-label="Make your cohorts finish.">
            <span aria-hidden="true">
              Make your <TypedWord /> finish.
            </span>
          </h1>
          <p className="lead">
            Learners lock a refundable deposit on Solana. Pass, and it comes back.
          </p>
          <div className="btn-row">
            <Link href="/console/sign-up" className="btn btn-primary">
              Get partner access
            </Link>
            <a href="#how" className="btn btn-tertiary">
              See how it works
            </a>
          </div>
        </div>
        <CommitmentDemo />
      </section>

      <section className="audience-card" aria-label="Who Lock-In is for">
        <div className="audience-half">
          <span className="icon-chip tint-sky" aria-hidden="true">
            <DashboardIcon />
          </span>
          <div className="stack-xs">
            <h2 className="h3">For platforms</h2>
            <p className="meta">Add refundable stakes to your courses.</p>
          </div>
          <Link href="/console/sign-up" className="btn btn-primary">
            Get partner access
          </Link>
        </div>
        <div className="audience-half">
          <span className="icon-chip tint-mint" aria-hidden="true">
            <BookIcon />
          </span>
          <div className="stack-xs">
            <h2 className="h3">For learners</h2>
            <p className="meta">Lock a deposit, finish, get it back.</p>
          </div>
          <a href={LEARN_URL} className="btn btn-secondary">
            Try Lock-In Learn
          </a>
        </div>
      </section>

      <section className="proof-strip" aria-label="Proof from Devnet">
        {PROOF_STATS.map((stat) => (
          <div key={stat.label} className="proof-tile">
            <a href={stat.href} className="proof-value mono">
              {stat.value}
            </a>
            <span className="proof-label">
              {stat.label}
              <InfoTip label={stat.label}>{stat.tip}</InfoTip>
            </span>
          </div>
        ))}
      </section>

      <section id="how" className="home-section" aria-labelledby="how-title">
        <h2 id="how-title" className="h2 flow-heading">
          How it works
        </h2>
        <FlowCarousel labels={FLOW.map((node) => node.title)}>
          {FLOW.map((node, index) => (
            <li key={node.title} className="flow-node">
              <span className={`icon-chip ${node.tint}`} aria-hidden="true">
                {node.icon}
              </span>
              <h3 className="h3 flow-node-title">
                <span className="mono flow-node-num">{index + 1}</span>
                {node.title}
                <InfoTip label={`${node.title} rules`}>{node.rules}</InfoTip>
              </h3>
              <p className="meta">{node.line}</p>
              {node.fragment}
            </li>
          ))}
        </FlowCarousel>
      </section>

      <section className="home-section" aria-labelledby="policies-title">
        <div className="section-head">
          <h2 id="policies-title" className="h2">
            Policies you can run
          </h2>
          <Link href="/showcase" className="btn btn-tertiary">
            See every Devnet run
          </Link>
        </div>
        <ul className="policy-grid">
          {POLICY_TYPES.map((policy) => {
            const run = evidenceById.get(policy.evidenceId);
            return (
              <li key={policy.kind} className={`policy-card ${policy.tint}`}>
                <span className="icon-chip" aria-hidden="true">
                  {POLICY_ICONS[policy.kind]}
                </span>
                <h3 className="h3">{policy.title}</h3>
                <p className="meta">{policy.line}</p>
                {run && (
                  <a href={repoDoc(run.doc)} className="policy-proof">
                    <CheckIcon /> Proven on Devnet
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="home-section" aria-labelledby="product-title">
        <div className="section-head">
          <h2 id="product-title" className="h2">
            See it working in Lock-In Learn
          </h2>
          <a href={LEARN_URL} className="btn btn-tertiary">
            Open Lock-In Learn
          </a>
        </div>
        <div className="screen-pair">
          <figure className="screen-frame">
            <Image
              src="/screens/learn-home.webp"
              alt="Lock-In Learn home: the deposit you lock, what comes back on a pass, and on a miss."
              width={1920}
              height={1000}
              sizes="(max-width: 860px) 100vw, 560px"
            />
            <figcaption className="meta">Learners see the stakes before they join.</figcaption>
          </figure>
          <figure className="screen-frame">
            <Image
              src="/screens/learn-course.webp"
              alt="A Lock-In Learn course page with the deposit terms panel beside the course header."
              width={1920}
              height={1000}
              sizes="(max-width: 860px) 100vw, 560px"
            />
            <figcaption className="meta">Every course shows what is on the line.</figcaption>
          </figure>
        </div>
      </section>

      <section className="home-section integrate" aria-labelledby="integrate-title">
        <div className="stack-md">
          <h2 id="integrate-title" className="h2">
            Integrate in three steps
          </h2>
          <ol className="integrate-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="step-dot mono" aria-hidden="true">
                  {index + 1}
                </span>
                <Link href={step.href}>{step.title}</Link>
              </li>
            ))}
          </ol>
        </div>
        <CodeBlock label="TypeScript" code={SDK_PREVIEW} copyable />
      </section>

      <section className="closing-band tint-mint" aria-labelledby="closing-title">
        <h2 id="closing-title" className="h2">
          Ready to make learners finish?
        </h2>
        <Link href="/console/sign-up" className="btn btn-primary">
          Get partner access
        </Link>
      </section>
    </>
  );
}
