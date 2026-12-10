import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | Lock-In Protocol" },
  robots: { index: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
