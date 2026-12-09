import type { Metadata } from "next";
import Link from "next/link";
import { formatUtcDayAndTime, shortenSolanaAddress } from "../../../lib/format";
import {
  type PassResolutionSource,
  loadPassProofForPage,
} from "../../../lib/server/pass-proof";
import { TopNavBar } from "../../_components/app-shell";
import { CheckCircleIcon, ExternalLinkIcon, UnlockIcon } from "../../_components/icons";
import { CopyButton } from "../../_components/ui-primitives";
import { CredentialOptInPanel } from "./credential-panel";
import { VerifyActions } from "./verify-actions";

export const dynamic = "force-dynamic";

function resolutionLabel(source: PassResolutionSource): string {
  if (source === "APPEAL_OVERTURNED") return "Passed via appeal";
  if (source === "INITIAL_REVIEW") return "Passed initial review";
  return "Confirmed PASS on-chain";
}

function outcomeStatusLabel(state: string, outcome: string | null): string {
  if (outcome === "FAIL") return "Did not pass (FAIL)";
  if (outcome === "CANCELLED") return "Cancelled";
  if (state === "PROVISIONAL_FAIL") return "Provisional fail (appeal window)";
  if (state === "APPEALED") return "Appeal under review";
  if (state === "ACTIVE") return "In progress (ACTIVE)";
  return state;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const result = await loadPassProofForPage(id);
  if (result.status === "VERIFIED") {
    return {
      title: `Verified Pass Proof · ${result.proof.courseTitle} · Lock-In`,
      description: `On-chain Solana Devnet completion proof for ${result.proof.courseTitle}.`,
    };
  }
  return {
    title: "Completion Verification · Lock-In",
    robots: { index: false, follow: false },
  };
}

export default async function VerifyProofPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadPassProofForPage(id);

  return (
    <>
      <section
        className="panel panel-hero panel-hero-compact stack-sm no-print"
        aria-labelledby="verify-hero-heading"
      >
        <TopNavBar variant="hero" />
        <div className="page-header-row" style={{ padding: 0 }}>
          <h1 id="verify-hero-heading" className="display-md">
            Completion Proof
          </h1>
          <Link href="/courses" className="btn btn-secondary">
            Browse courses
          </Link>
        </div>
        <p className="prose">
          Public on-chain verification for confirmed PASS outcomes on Solana Devnet.
        </p>
      </section>

      {result.status === "VERIFIED" ? (
        <>
          <article
            className="panel verify-proof-card stack-lg"
            aria-labelledby="verified-proof-heading"
          >
          <div className="stack-md">
            <span className="section-kicker">Lock-In · Solana Devnet Completion Proof</span>
            <h2 id="verified-proof-heading" className="display-md">
              {result.proof.courseTitle}
            </h2>
            <div className="brass-seal">
              <CheckCircleIcon width={18} height={18} />
              <span>Verified PASS · {resolutionLabel(result.proof.resolutionSource)}</span>
            </div>
            <p className="prose">
              This record confirms that the commitment below reached a finalized{" "}
              <strong>PASS</strong> outcome on Solana Devnet. Private quiz answers, project links,
              and reviewer notes are intentionally excluded from public proofs.
            </p>
          </div>

          <hr className="section-rule" />

          <dl className="kv-list">
            <div className="kv-row">
              <dt>Course</dt>
              <dd>{result.proof.courseTitle}</dd>
            </div>
            <div className="kv-row">
              <dt>Passing guide version</dt>
              <dd className="mono">{result.proof.rubricVersion}</dd>
            </div>
            <div className="kv-row">
              <dt>Outcome</dt>
              <dd>
                <strong>PASS</strong> ({resolutionLabel(result.proof.resolutionSource)})
              </dd>
            </div>
            <div className="kv-row">
              <dt>Passed on (UTC)</dt>
              <dd className="mono">{formatUtcDayAndTime(result.proof.finalizedAt)}</dd>
            </div>
            {result.proof.settledAt && (
              <div className="kv-row">
                <dt>Principal settled (UTC)</dt>
                <dd className="mono">{formatUtcDayAndTime(result.proof.settledAt)}</dd>
              </div>
            )}
            <div className="kv-row">
              <dt>Learner wallet</dt>
              <dd style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="money" title={result.proof.learnerWallet}>
                  {shortenSolanaAddress(result.proof.learnerWallet, 8, 8)}
                </span>
                <CopyButton value={result.proof.learnerWallet} label="learner wallet" />
              </dd>
            </div>
          </dl>

          <hr className="section-rule" />

          <div className="stack-md">
            <h3 className="panel-h3">On-chain verification links (Solana Devnet)</h3>
            <dl className="kv-list">
              <div className="kv-row">
                <dt>Commitment PDA</dt>
                <dd
                  style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
                >
                  <a
                    href={result.proof.commitmentExplorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nav-link"
                    style={{ padding: 0, minHeight: "auto", display: "inline-flex", gap: 6 }}
                  >
                    <span className="money" title={result.proof.commitmentAddress}>
                      {shortenSolanaAddress(result.proof.commitmentAddress, 8, 8)}
                    </span>
                    <ExternalLinkIcon width={14} height={14} />
                  </a>
                  <CopyButton value={result.proof.commitmentAddress} label="commitment PDA" />
                </dd>
              </div>
              <div className="kv-row">
                <dt>Outcome transaction</dt>
                <dd
                  style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
                >
                  {result.proof.decisionTxSignature && result.proof.decisionTxExplorerUrl ? (
                    <>
                      <a
                        href={result.proof.decisionTxExplorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="nav-link"
                        style={{ padding: 0, minHeight: "auto", display: "inline-flex", gap: 6 }}
                      >
                        <span className="money" title={result.proof.decisionTxSignature}>
                          {shortenSolanaAddress(result.proof.decisionTxSignature, 8, 8)}
                        </span>
                        <ExternalLinkIcon width={14} height={14} />
                      </a>
                      <CopyButton
                        value={result.proof.decisionTxSignature}
                        label="outcome transaction signature"
                      />
                    </>
                  ) : (
                    <span className="meta-text">
                      Confirmed on Commitment PDA (inspect transaction history via Explorer link
                      above).
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          <VerifyActions proofId={result.proof.proofId} />
        </article>

        <CredentialOptInPanel
          proofId={id}
          commitmentAddress={result.proof.commitmentAddress}
          policyAddress={result.proof.policyAddress}
          courseId={result.proof.courseId}
          courseTitle={result.proof.courseTitle}
          learnerWallet={result.proof.learnerWallet}
          finalizedAt={result.proof.finalizedAt}
        />
        </>
      ) : result.status === "NOT_PASSED" ? (
        <section className="panel stack-md" aria-labelledby="not-passed-heading">
          <div className="stack-sm" style={{ gap: 4 }}>
            <span className="section-kicker">No verified passing proof</span>
            <h2 id="not-passed-heading" className="section-h2">
              This commitment has not passed
            </h2>
          </div>
          <p className="prose">
            Completion proofs are only issued after a confirmed <strong>PASS</strong> outcome on
            Solana Devnet. This commitment is currently recorded as{" "}
            <strong>{outcomeStatusLabel(result.commitmentState, result.outcome)}</strong>.
          </p>
          <dl className="kv-list">
            <div className="kv-row">
              <dt>Commitment PDA</dt>
              <dd style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <a
                  href={result.commitmentExplorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nav-link"
                  style={{ padding: 0, minHeight: "auto", display: "inline-flex", gap: 6 }}
                >
                  <span className="money">{shortenSolanaAddress(result.commitmentAddress, 8, 8)}</span>
                  <ExternalLinkIcon width={14} height={14} />
                </a>
              </dd>
            </div>
          </dl>
          <div className="action-row">
            <Link href="/courses" className="btn btn-secondary">
              Browse courses
            </Link>
          </div>
        </section>
      ) : result.status === "UNAVAILABLE" ? (
        <section className="panel stack-md" aria-labelledby="verify-unavailable-heading" role="alert">
          <h2 id="verify-unavailable-heading" className="section-h2">
            Could not verify on-chain state right now
          </h2>
          <p className="prose">{result.message}</p>
          <div className="action-row">
            <Link href={`/verify/${encodeURIComponent(id)}`} className="btn btn-primary">
              Try again
            </Link>
          </div>
        </section>
      ) : (
        <section className="panel stack-md" aria-labelledby="verify-not-found-heading">
          <div className="stack-sm" style={{ gap: 4 }}>
            <span className="section-kicker">Not found</span>
            <h2 id="verify-not-found-heading" className="section-h2">
              Verification record not found
            </h2>
          </div>
          <p className="prose">
            No confirmed Lock-In completion commitment matches this verification ID on Solana
            Devnet. Double-check the link or commitment PDA address.
          </p>
          <div className="action-row">
            <Link href="/courses" className="btn btn-primary">
              Browse courses
            </Link>
            <Link href="/dashboard" className="btn btn-secondary">
              <UnlockIcon width={16} height={16} />
              <span>My Progress</span>
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
