"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import lockInLogo from "../../../../design-system/assets/lock-in-logo.png";
import { consoleApi } from "../../lib/console-api";

const NAV = [
  { href: "/", label: "Protocol" },
  { href: "/showcase", label: "Showcase" },
  { href: "/docs", label: "Docs" },
] as const;

function NavLinks({ pathname }: { pathname: string }) {
  return (
    <>
      {NAV.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="nav-link"
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasPartnerSession, setHasPartnerSession] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Inside the Console and Admin the sidebar holds the account; the header keeps only the brand.
  const inWorkspace = pathname.startsWith("/console") || pathname.startsWith("/admin");

  // Close the mobile menu after navigating.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on every route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (inWorkspace) return;
    let cancelled = false;
    void consoleApi.me().then((result) => {
      if (!cancelled) setHasPartnerSession(result.kind === "ok");
    });
    return () => {
      cancelled = true;
    };
  }, [inWorkspace]);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen, closeMenu]);

  const authLinks = inWorkspace ? null : hasPartnerSession ? (
    <Link href="/console" className="btn btn-primary btn-small">
      Console
    </Link>
  ) : (
    <>
      <Link href="/console/sign-in" className="btn btn-tertiary btn-small">
        Sign in
      </Link>
      <Link href="/console/sign-up" className="btn btn-primary btn-small">
        Get partner access
      </Link>
    </>
  );

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" aria-label="Lock-In Protocol home">
            <Image src={lockInLogo} className="brand-logo" alt="" sizes="132px" loading="eager" />
            <span className="brand-product" aria-hidden="true">
              Protocol
            </span>
          </Link>
          <nav className="site-nav" aria-label="Primary">
            <NavLinks pathname={pathname} />
          </nav>
          <div className="header-tools">
            <span className="desktop-auth">{authLinks}</span>
            <button
              ref={menuButtonRef}
              type="button"
              className="menu-btn"
              aria-expanded={menuOpen}
              aria-controls="menu-sheet"
              onClick={() => setMenuOpen((open) => !open)}
            >
              Menu
            </button>
          </div>
        </div>
        <nav
          id="menu-sheet"
          className="menu-sheet"
          aria-label="Mobile"
          data-open={menuOpen}
          hidden={!menuOpen}
        >
          <NavLinks pathname={pathname} />
          {authLinks && <div className="menu-auth">{authLinks}</div>}
        </nav>
      </header>
      {menuOpen ? (
        <button
          type="button"
          className="menu-scrim"
          aria-label="Close menu"
          tabIndex={-1}
          onClick={closeMenu}
        />
      ) : null}
    </>
  );
}
