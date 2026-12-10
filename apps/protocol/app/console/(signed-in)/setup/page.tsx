import type { Metadata } from "next";
import { SetupView } from "./setup-view";

export const metadata: Metadata = {
  title: "Integration setup",
  description: "Configure your signing key, API key, Devnet commitment policy, and SDK.",
  robots: { index: false },
};

export default function ConsoleSetupPage() {
  return <SetupView />;
}
