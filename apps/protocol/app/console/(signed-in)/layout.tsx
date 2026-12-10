import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ConsoleSession } from "../_components/console-session";

export const metadata: Metadata = {
  robots: { index: false },
};

export default function SignedInConsoleLayout({ children }: { children: ReactNode }) {
  return <ConsoleSession>{children}</ConsoleSession>;
}
