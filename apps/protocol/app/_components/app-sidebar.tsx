"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export interface SidebarItem {
  href: string;
  label: string;
  icon: ReactNode;
  note?: string;
  /** Exact match only, for index routes like /console. */
  exact?: boolean;
  /** Extra path prefixes that also mark this item active. */
  also?: string[];
}

/** Console and Admin navigation: one icon per destination, a black indicator on the active one. */
export function AppSidebar({
  label,
  items,
  children,
}: {
  label: string;
  items: SidebarItem[];
  children?: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  return (
    <aside className="app-sidebar" aria-label={label}>
      {items.length > 0 && (
        <nav className="sidebar-nav" aria-label={`${label} sections`}>
          {items.map((item) => {
            const active =
              (item.exact ? pathname === item.href : pathname.startsWith(item.href)) ||
              (item.also ?? []).some((prefix) => pathname.startsWith(prefix));
            return (
              <Link
                key={item.href}
                href={item.href}
                className="sidebar-link"
                aria-current={active ? "page" : undefined}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.note && <span className="sidebar-link-note">{item.note}</span>}
              </Link>
            );
          })}
        </nav>
      )}
      {children}
    </aside>
  );
}
