"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import lockInLogo from "../../../../design-system/assets/lock-in-logo.png";
import {
  formatDurationFriendly,
  formatSlashPercent,
  formatUsdcAmount,
  shortenSolanaAddress,
} from "../../lib/format";
import {
  MOCK_CHALLENGE,
  MOCK_WALLET_ADDRESS,
  SCENARIOS,
  type SubmissionMockMode,
} from "../../lib/policy";
import {
  AlertIcon,
  CloseIcon,
  MenuIcon,
  MoonIcon,
  SlidersIcon,
  BookIcon,
  DashboardIcon,
  HomeIcon,
  RouteIcon,
  SummitIcon,
  SunIcon,
  WalletIcon,
} from "./icons";
import { StatusChip, commitmentStatus } from "./commitment-status";
import { useMockApp } from "./mock-provider";
import { Modal } from "./modal";
import { CopyButton } from "./ui-primitives";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: HomeIcon },
  { href: "/dashboard", label: "My learning", icon: DashboardIcon },
  { href: "/courses", label: "Courses", icon: BookIcon },
  { href: "/paths", label: "Paths", icon: RouteIcon },
  { href: "/challenges", label: "Challenges", icon: SummitIcon },
] as const;

function isNavActive(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/courses") return pathname.startsWith("/courses") || pathname === "/rules";
  return pathname.startsWith(href);
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <>
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="nav-link"
          aria-current={isNavActive(item.href, pathname) ? "page" : undefined}
          onClick={onNavigate}
        >
          <item.icon width={20} height={20} />
          <span>{item.label}</span>
        </Link>
      ))}
    </>
  );
}

function SidebarCourse() {
  const { course, scenario } = useMockApp();
  const commitment = scenario.data?.commitment ?? null;
  if (!course || !commitment) return null;
  return (
    <div className="sidebar-course">
      <span className="meta-text">Your course</span>
      <span className="sidebar-course-title">{course.title}</span>
      <StatusChip status={commitmentStatus(commitment)} />
      <Link href="/dashboard" className="btn btn-secondary btn-block">
        Open My learning
      </Link>
    </div>
  );
}

function SiteHeader({ onOpenMenu, menuOpen }: { onOpenMenu: () => void; menuOpen: boolean }) {
  const { scenario, wrongNetwork, theme, setWrongNetwork, openModal, toggleTheme } = useMockApp();

  const isSignedIn = scenario.status !== 401;
  const walletAddress = scenario.data?.wallet ?? MOCK_WALLET_ADDRESS;

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand-link" aria-label="Lock-In home">
          <Image src={lockInLogo} className="brand-logo" alt="" sizes="144px" loading="eager" />
        </Link>

        <div className="header-actions">
          <button
            type="button"
            className="icon-btn desktop-only-control"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
          >
            {theme === "dark" ? <SunIcon width={18} height={18} /> : <MoonIcon width={18} height={18} />}
          </button>

          {!isSignedIn ? (
            <button type="button" className="wallet-chip" onClick={() => openModal("connect")}>
              <WalletIcon width={16} height={16} />
              <span>Sign in</span>
            </button>
          ) : wrongNetwork ? (
            <button
              type="button"
              className="wallet-chip wallet-chip-danger"
              onClick={() => setWrongNetwork(false)}
            >
              <AlertIcon width={16} height={16} />
              <span>Switch to Devnet</span>
            </button>
          ) : (
            <button
              type="button"
              className="wallet-chip"
              onClick={() => openModal("connect")}
              aria-label={`Wallet ${walletAddress}. Open account`}
            >
              <WalletIcon width={16} height={16} />
              <span className="money">{shortenSolanaAddress(walletAddress)}</span>
            </button>
          )}

          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={onOpenMenu}
            aria-expanded={menuOpen}
            aria-label="Open menu"
          >
            <MenuIcon width={18} height={18} />
            <span>Menu</span>
          </button>
        </div>
      </div>
    </header>
  );
}

const SCENARIO_GROUPS = [
  "Auth & Errors",
  "Pre-Lock",
  "Active",
  "Review & Appeal",
  "Final & Settled",
] as const;

const SUBMISSION_MODES: readonly { id: SubmissionMockMode; label: string }[] = [
  { id: "accepted", label: "201 Accepted" },
  { id: "replay", label: "200 Idempotent replay" },
  { id: "conflict", label: "409 Idempotency conflict" },
  { id: "closed", label: "409 Submission closed" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    mode,
    course,
    scenarioId,
    scenario,
    submissionMockMode,
    isBusy,
    wrongNetwork,
    enrollmentPaused,
    activeModal,
    openModal,
    theme,
    actionError,
    txPhase,
    setScenarioId,
    setSubmissionMockMode,
    setWrongNetwork,
    setEnrollmentPaused,
    closeModal,
    toggleTheme,
    simulateSignIn,
    simulateSignOut,
    simulateWithdraw,
    simulateAppeal,
  } = useMockApp();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [devDrawerOpen, setDevDrawerOpen] = useState(false);
  const [origin, setOrigin] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const challengePreview = origin
    ? MOCK_CHALLENGE.message.replace("Origin: http://localhost:3000", `Origin: ${origin}`)
    : MOCK_CHALLENGE.message;

  const isSignedIn = scenario.status !== 401;
  const walletAddress = scenario.data?.wallet ?? MOCK_WALLET_ADDRESS;
  const cohort = course?.cohort;

  useEffect(() => {
    if (!devDrawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDevDrawerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [devDrawerOpen]);

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <section className="devnet-strip" aria-label="Environment notice">
        <span className="devnet-label">Test USDC · Devnet</span>
        <span>Practice mode, no real money</span>
      </section>

      <SiteHeader onOpenMenu={() => setMobileNavOpen(true)} menuOpen={mobileNavOpen} />

      <div className="app-frame">
        <aside className="app-sidebar" aria-label="Sidebar">
          <nav className="sidebar-nav" aria-label="Primary">
            <NavLinks pathname={pathname} />
          </nav>
          <SidebarCourse />
        </aside>

        <div className="app-main">
      <main id="main-content" className="page-shell">
        {children}
      </main>

      <footer className="shell-footer">
        <div className="footer-inner">
          <div className="footer-links">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          </div>
          <span className="meta-text">Pilot test mode · No real money</span>
        </div>
      </footer>
        </div>
      </div>

      <Modal open={mobileNavOpen} title="Menu" onClose={() => setMobileNavOpen(false)}>
        <div className="stack-md">
          <nav className="mobile-nav" aria-label="Mobile">
            <NavLinks pathname={pathname} onNavigate={() => setMobileNavOpen(false)} />
          </nav>
          <div className="action-row" style={{ paddingTop: 12, borderTop: "1px solid var(--line)" }}>
            <button type="button" className="btn btn-secondary" onClick={toggleTheme}>
              {theme === "dark" ? <SunIcon width={18} height={18} /> : <MoonIcon width={18} height={18} />}
              <span>{theme === "dark" ? "Light theme" : "Dark theme"}</span>
            </button>
            {isSignedIn && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setMobileNavOpen(false);
                  openModal("connect");
                }}
              >
                <WalletIcon width={18} height={18} />
                <span>Account</span>
              </button>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={activeModal === "connect"}
        title={isSignedIn ? "Your account" : "Sign in to Lock-In"}
        onClose={closeModal}
      >
        {!isSignedIn ? (
          <div className="stack-md">
            <p className="prose">
              {course?.cohort.openCourse
                ? "Sign in with Phantom to start the course or track your progress."
                : "Sign in with Phantom to check your class invite, lock your deposit, and track your progress."}
            </p>
            <p className="meta-text">
              Lock-In has no accounts or passwords. Your wallet signs a one-time message, and that
              signature is your sign-in.
            </p>
            {actionError && (
              <div className="callout-danger" role="alert">
                <p style={{ margin: 0 }}>{actionError}</p>
              </div>
            )}
            {mode === "mock" && (
              <details className="details-box">
                <summary className="details-summary">View sign-in message</summary>
                <div className="details-body">
                  <pre className="code-block" style={{ marginTop: 0 }}>
                    {challengePreview}
                  </pre>
                </div>
              </details>
            )}
            <div className="action-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={simulateSignIn}
                disabled={isBusy}
              >
                {isBusy ? (txPhase ?? "Signing in...") : "Continue with Phantom"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={closeModal}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="stack-md">
            <dl className="kv-list">
              <div className="kv-row">
                <dt>Wallet</dt>
                <dd style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="money">{shortenSolanaAddress(walletAddress, 8, 8)}</span>
                  <CopyButton value={walletAddress} label="wallet address" />
                </dd>
              </div>
              <div className="kv-row">
                <dt>Status</dt>
                <dd>Signed in (test mode)</dd>
              </div>
            </dl>
            <div className="action-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  simulateSignOut();
                  closeModal();
                }}
              >
                Sign out
              </button>
              <button type="button" className="btn btn-tertiary" onClick={closeModal}>
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {cohort && (
        <>
          <Modal
            open={activeModal === "withdraw"}
            title="Leave class early"
            onClose={closeModal}
          >
            <div className="stack-md">
              <div className="callout-tint stack-sm">
                <div className="action-row" style={{ gap: 8 }}>
                  <AlertIcon width={18} height={18} />
                  <strong>Your deadline moves to right now.</strong>
                </div>
                <p className="hero-meta-text" style={{ margin: 0 }}>
                  You will not be able to submit new work. Anything you already sent will still be
                  reviewed. If it does not pass,{" "}
                  <span className="money">{formatUsdcAmount(cohort.openingPreview.failRefund, cohort.decimals)}</span> is refunded and{" "}
                  <span className="money">{formatUsdcAmount(cohort.openingPreview.failSlash, cohort.decimals)}</span> (
                  {formatSlashPercent(cohort.slashBps)}) is deducted.
                </p>
              </div>
              {actionError && (
                <div className="callout-danger" role="alert">
                  <p style={{ margin: 0 }}>{actionError}</p>
                </div>
              )}
              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-danger-fill"
                  onClick={simulateWithdraw}
                  disabled={isBusy}
                >
                  {isBusy ? (txPhase ?? "Leaving class...") : "Confirm & leave"}
                </button>
                <button type="button" className="btn btn-secondary" onClick={closeModal}>
                  Keep learning
                </button>
              </div>
            </div>
          </Modal>

          <Modal
            open={activeModal === "appeal"}
            title="Request a review appeal"
            onClose={closeModal}
          >
            <div className="stack-md">
              <p className="prose">
                Your full <span className="money">{formatUsdcAmount(cohort.openingPreview.principal, cohort.decimals)} Test USDC</span> deposit stays
                held while a different reviewer rechecks your work within{" "}
                <strong>{formatDurationFriendly(cohort.appealReviewSeconds)}</strong>. If the review is
                late, you get a full refund.
              </p>
              {scenario.data?.commitment?.reason && (
                <div className="callout-tint stack-sm">
                  <span className="section-kicker">Feedback from first review</span>
                  <p style={{ margin: 0 }}>{scenario.data.commitment.reason}</p>
                </div>
              )}
              {actionError && (
                <div className="callout-danger" role="alert">
                  <p style={{ margin: 0 }}>{actionError}</p>
                </div>
              )}
              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={simulateAppeal}
                  disabled={isBusy}
                >
                  {isBusy ? (txPhase ?? "Submitting appeal...") : "Submit appeal"}
                </button>
                <button type="button" className="btn btn-secondary" onClick={closeModal}>
                  Cancel
                </button>
              </div>
            </div>
          </Modal>
        </>
      )}

      {mode === "mock" && (
        <div className="dev-drawer-anchor">
          <button
            type="button"
            className="dev-drawer-trigger"
            onClick={() => setDevDrawerOpen((prev) => !prev)}
            aria-expanded={devDrawerOpen}
            aria-controls="dev-fixture-drawer"
          >
            <SlidersIcon width={16} height={16} />
            <span>Dev: {scenarioId}</span>
          </button>
        </div>
      )}

      {mode === "mock" && devDrawerOpen && (
        <aside
          id="dev-fixture-drawer"
          className="dev-drawer-panel"
          aria-label="Mock fixture simulator"
        >
          <div className="modal-header" style={{ marginBottom: 8 }}>
            <strong className="mono" style={{ fontSize: "0.84rem" }}>
              Dev fixture simulator
            </strong>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDevDrawerOpen(false)}
              aria-label="Close fixture simulator"
            >
              <CloseIcon width={16} height={16} />
            </button>
          </div>

          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="sr-only">Commitment fixture scenario</legend>
            {SCENARIO_GROUPS.map((group) => (
              <div key={group}>
                <div className="dev-group-title">{group}</div>
                {SCENARIOS.filter((item) => item.group === group).map((item) => (
                  <label key={item.id} className="dev-radio-row">
                    <input
                      type="radio"
                      name="dev-scenario"
                      value={item.id}
                      checked={scenarioId === item.id}
                      onChange={() => setScenarioId(item.id)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            ))}
          </fieldset>

          <div className="dev-group-title">Submission response</div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="sr-only">Submission response fixture</legend>
            {SUBMISSION_MODES.map((mode) => (
              <label key={mode.id} className="dev-radio-row">
                <input
                  type="radio"
                  name="dev-submission-mode"
                  value={mode.id}
                  checked={submissionMockMode === mode.id}
                  onChange={() => setSubmissionMockMode(mode.id)}
                />
                <span>{mode.label}</span>
              </label>
            ))}
          </fieldset>

          <div className="dev-group-title">Edge toggles</div>
          <label className="dev-radio-row">
            <input
              type="checkbox"
              checked={wrongNetwork}
              onChange={(event) => setWrongNetwork(event.target.checked)}
            />
            <span>Simulate wrong network</span>
          </label>
          <label className="dev-radio-row">
            <input
              type="checkbox"
              checked={enrollmentPaused}
              onChange={(event) => setEnrollmentPaused(event.target.checked)}
            />
            <span>Class enrollment paused</span>
          </label>
        </aside>
      )}
    </>
  );
}
