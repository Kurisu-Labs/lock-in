"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import lockInLogo from "../../../../design-system/assets/lock-in-logo.png";

const NAV = [
  { href: "/", label: "Protocol" },
  { href: "/showcase", label: "Showcase" },
  { href: "/docs", label: "Docs" },
] as const;

type Theme = "light" | "dark";

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />
    </svg>
  );
}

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
  const [theme, setTheme] = useState<Theme>("light");
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setTheme(readTheme());
  }, []);

  // Close the mobile menu after navigating.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on every route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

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

  const toggleTheme = () => {
    const next: Theme = readTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("lockin_theme", next);
    } catch {
      // Storage can be blocked; the theme still changes for this visit.
    }
    setTheme(next);
  };

  const nextTheme = theme === "dark" ? "light" : "dark";
  // Inside the Console and Admin the sidebar holds the account; the header keeps only the brand.
  const inWorkspace = pathname.startsWith("/console") || pathname.startsWith("/admin");
  const authLinks = inWorkspace ? null : (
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
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${nextTheme} theme`}
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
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
      </header>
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
    </>
  );
}
