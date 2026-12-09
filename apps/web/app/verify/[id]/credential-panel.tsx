"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiGetProofCredential, apiIssueMyCredential } from "../../../lib/client/api";
import {
  type CredentialPanelState,
  EXCLUDED_PRIVATE_CREDENTIAL_FIELDS,
  ON_CHAIN_CREDENTIAL_FIELDS,
  buildMockInitialCredentialState,
  buildMockIssuedCredential,
  mapIssueCredentialResponse,
  mapProofCredentialStatusResponse,
} from "../../../lib/credential";
import { formatUtcDayAndTime, shortenSolanaAddress } from "../../../lib/format";
import {
  AlertIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  InfoIcon,
  LockIcon,
  RefreshIcon,
} from "../../_components/icons";
import { useMockApp } from "../../_components/mock-provider";
import { Modal } from "../../_components/modal";
import { CopyButton } from "../../_components/ui-primitives";

export interface CredentialOptInPanelProps {
  proofId: string;
  commitmentAddress: string;
  policyAddress: string;
  courseId: string;
  courseTitle: string;
  learnerWallet: string;
  finalizedAt: string;
}

export function CredentialOptInPanel({
  proofId,
  commitmentAddress,
  policyAddress,
  courseId,
  courseTitle,
  learnerWallet,
  finalizedAt,
}: CredentialOptInPanelProps) {
  const { mode, scenario, openModal } = useMockApp();
  const [state, setState] = useState<CredentialPanelState>(() =>
    mode === "live"
      ? { kind: "loading" }
      : buildMockInitialCredentialState({
          proofId,
          commitmentAddress,
          policyAddress,
          courseId,
          courseTitle,
          learnerWallet,
          finalizedAt,
        }),
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isMinting, setIsMinting] = useState(false);
  const [mintError, setMintError] = useState<string | null>(null);
  const [cancelledOptIn, setCancelledOptIn] = useState(false);

  const timerRef = useRef<number | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const refreshCredentialStatus = useCallback(() => {
    const requestId = ++requestIdRef.current;

    if (mode !== "live") {
      setState(
        buildMockInitialCredentialState({
          proofId,
          commitmentAddress,
          policyAddress,
          courseId,
          courseTitle,
          learnerWallet,
          finalizedAt,
        }),
      );
      return;
    }

    setState({ kind: "loading" });

    void apiGetProofCredential(commitmentAddress).then((res) => {
      if (requestId !== requestIdRef.current) return;
      setState(mapProofCredentialStatusResponse(res));
    });
  }, [
    commitmentAddress,
    courseId,
    courseTitle,
    finalizedAt,
    learnerWallet,
    mode,
    policyAddress,
    proofId,
  ]);

  useEffect(() => {
    refreshCredentialStatus();
  }, [refreshCredentialStatus]);

  const isSignedIn = scenario.status !== 401;
  const sessionWallet = isSignedIn ? (scenario.data?.wallet ?? null) : null;
  const isProofOwner = Boolean(sessionWallet && sessionWallet === learnerWallet);

  const handleOpenConfirm = () => {
    setMintError(null);
    setCancelledOptIn(false);
    setConfirmOpen(true);
  };

  const handleCancelConfirm = () => {
    if (isMinting) return;
    setConfirmOpen(false);
    setMintError(null);
    setCancelledOptIn(true);
  };

  const handleConfirmMint = async () => {
    setMintError(null);
    setCancelledOptIn(false);
    setIsMinting(true);

    if (mode !== "live") {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const mockCredential = buildMockIssuedCredential({
          commitmentAddress,
          policyAddress,
          courseId,
          courseTitle,
          learnerWallet,
          finalizedAt,
        });
        setState({
          kind: "issued",
          commitmentAddress,
          credential: mockCredential,
          notice: "Non-transferable Devnet credential minted and verified on-chain (mock preview).",
        });
        setIsMinting(false);
        setConfirmOpen(false);
      }, 320);
      return;
    }

    try {
      const response = await apiIssueMyCredential(commitmentAddress);
      const outcome = mapIssueCredentialResponse(response);
      if (outcome.ok) {
        setState({
          kind: "issued",
          commitmentAddress,
          credential: outcome.credential,
          notice: outcome.notice,
        });
        setConfirmOpen(false);
        return;
      }

      if (outcome.status === 401) {
        setConfirmOpen(false);
        openModal("connect");
        return;
      }

      setMintError(outcome.message);
    } finally {
      setIsMinting(false);
    }
  };

  return (
    <section
      className="panel verify-proof-card stack-md"
      aria-labelledby="credential-section-heading"
    >
      <div className="page-header-row" style={{ padding: 0 }}>
        <div className="stack-sm" style={{ gap: 6 }}>
          <span className="section-kicker">Solana Devnet · Completion Credential (SBT)</span>
          <h2 id="credential-section-heading" className="section-h2">
            Non-transferable completion credential
          </h2>
        </div>

        {state.kind === "issued" && (
          <span className="status-badge status-badge-success">
            <CheckCircleIcon width={14} height={14} />
            <span>Verified non-transferable SBT</span>
          </span>
        )}
        {state.kind === "not_issued" && (
          <span className="status-badge status-badge-neutral">
            <LockIcon width={14} height={14} />
            <span>Optional · Not minted yet</span>
          </span>
        )}
        {state.kind === "unavailable" && (
          <span className="status-badge status-badge-danger">
            <AlertIcon width={14} height={14} />
            <span>503 · Status unavailable</span>
          </span>
        )}
      </div>

      {state.kind === "loading" && (
        <div
          className="stack-md"
          role="status"
          aria-busy="true"
          aria-label="Checking completion credential status"
        >
          <div className="skeleton-line" style={{ width: "44%" }} />
          <div className="skeleton-line" style={{ width: "80%" }} />
        </div>
      )}

      {state.kind === "unavailable" && (
        <div className="stack-md no-print">
          <div className="callout-danger stack-sm" role="alert">
            <div className="feedback-inline-danger">
              <AlertIcon width={18} height={18} />
              <span>Could not verify credential status on Solana Devnet</span>
            </div>
            <p className="prose" style={{ margin: 0 }}>
              {state.message}
            </p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={refreshCredentialStatus}
            >
              <RefreshIcon width={16} height={16} />
              <span>Retry check</span>
            </button>
          </div>
        </div>
      )}

      {state.kind === "issued" && (
        <div className="stack-md">
          {state.notice && (
            <div className="callout-success" role="status">
              <div className="feedback-inline-success">
                <CheckCircleIcon width={18} height={18} />
                <span>{state.notice}</span>
              </div>
            </div>
          )}

          <p className="prose">
            This SPL Token-2022 credential is bound to the passing learner wallet with the{" "}
            <span className="mono">NonTransferable</span> extension, immutable metadata, and supply
            locked at <span className="mono">1</span>. Private quiz scores, artifact links, and
            reviewer notes are excluded from on-chain metadata.
          </p>

          <dl className="kv-list">
            <div className="kv-row">
              <dt>Standard</dt>
              <dd className="mono">SPL Token-2022 · NonTransferable</dd>
            </div>
            <div className="kv-row">
              <dt>Credential level</dt>
              <dd>
                <strong>{state.credential.level}</strong> (baseline, no grade tier)
              </dd>
            </div>
            <div className="kv-row">
              <dt>Credential mint</dt>
              <dd style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <a
                  href={state.credential.mintExplorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nav-link"
                  style={{ padding: 0, minHeight: "auto", display: "inline-flex", gap: 6 }}
                >
                  <span className="money" title={state.credential.mintAddress}>
                    {shortenSolanaAddress(state.credential.mintAddress, 8, 8)}
                  </span>
                  <ExternalLinkIcon width={14} height={14} />
                </a>
                <CopyButton value={state.credential.mintAddress} label="credential mint address" />
              </dd>
            </div>
            <div className="kv-row">
              <dt>Mint transaction</dt>
              <dd style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <a
                  href={state.credential.txExplorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nav-link"
                  style={{ padding: 0, minHeight: "auto", display: "inline-flex", gap: 6 }}
                >
                  <span className="money" title={state.credential.txSignature}>
                    {shortenSolanaAddress(state.credential.txSignature, 8, 8)}
                  </span>
                  <ExternalLinkIcon width={14} height={14} />
                </a>
                <CopyButton value={state.credential.txSignature} label="mint transaction signature" />
              </dd>
            </div>
            <div className="kv-row">
              <dt>Issuer</dt>
              <dd style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="money" title={state.credential.issuerAddress}>
                  {shortenSolanaAddress(state.credential.issuerAddress, 8, 8)}
                </span>
                <CopyButton value={state.credential.issuerAddress} label="issuer address" />
              </dd>
            </div>
            <div className="kv-row">
              <dt>Issued on (UTC)</dt>
              <dd className="mono">{formatUtcDayAndTime(state.credential.issuedAt)}</dd>
            </div>
          </dl>
        </div>
      )}

      {state.kind === "not_issued" && (
        <div className="stack-md no-print">
          <p className="prose">
            Passing learners can opt in to mint one permanent, non-transferable SPL Token-2022
            credential on Solana Devnet. Credentials use a single baseline <strong>PASS</strong>{" "}
            level and never publish raw quiz scores, artifact URLs, or reviewer notes.
          </p>

          {!isSignedIn && (
            <div className="callout-tint stack-sm">
              <div className="path-inline-note">
                <InfoIcon width={16} height={16} />
                <strong>Opt-in requires the passing learner wallet</strong>
              </div>
              <p className="meta-text" style={{ margin: 0, color: "var(--ink-2)" }}>
                If this completion proof belongs to you, sign in with your Phantom wallet to opt in
                to minting your Devnet credential.
              </p>
              <div className="action-row" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => openModal("connect")}
                >
                  Sign in with wallet
                </button>
              </div>
            </div>
          )}

          {isSignedIn && !isProofOwner && (
            <div className="callout-tint stack-sm">
              <div className="path-inline-note">
                <InfoIcon width={16} height={16} />
                <strong>Signed in with a different wallet</strong>
              </div>
              <p className="meta-text" style={{ margin: 0, color: "var(--ink-2)" }}>
                Only the passing learner wallet (
                <span className="mono">{shortenSolanaAddress(learnerWallet, 6, 6)}</span>) can opt in
                to issue this completion credential.
              </p>
            </div>
          )}

          {isProofOwner && (
            <div className="stack-sm">
              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleOpenConfirm}
                  disabled={isMinting}
                >
                  Mint Devnet credential (opt-in)
                </button>
                {mode === "live" && (
                  <button
                    type="button"
                    className="btn btn-tertiary"
                    onClick={refreshCredentialStatus}
                  >
                    Refresh status
                  </button>
                )}
              </div>

              {cancelledOptIn && (
                <p className="meta-text" role="status" style={{ margin: 0 }}>
                  Opt-in cancelled. No credential was minted on Solana Devnet.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <Modal
        open={confirmOpen}
        title="Opt in to mint Devnet credential"
        onClose={handleCancelConfirm}
      >
        <div className="stack-md">
          <p className="prose">
            Confirm that you want Lock-In to mint one permanent, non-transferable SPL Token-2022
            credential (<span className="mono">level: PASS</span>) to your wallet on Solana Devnet.
          </p>

          <div className="callout-tint stack-sm">
            <strong className="panel-h3">Written publicly on Solana Devnet</strong>
            <ul className="lab-check-list">
              {ON_CHAIN_CREDENTIAL_FIELDS.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
          </div>

          <div className="stack-sm">
            <strong className="panel-h3">Excluded (stays off-chain)</strong>
            <ul className="lab-check-list">
              {EXCLUDED_PRIVATE_CREDENTIAL_FIELDS.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
          </div>

          {mintError && (
            <div className="callout-danger" role="alert">
              <p style={{ margin: 0 }}>{mintError}</p>
            </div>
          )}

          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmMint}
              disabled={isMinting}
            >
              {isMinting ? "Minting on Devnet..." : "Confirm & mint credential"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCancelConfirm}
              disabled={isMinting}
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
