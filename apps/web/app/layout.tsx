import type { Metadata } from "next";
import { Figtree, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import lockInSymbol from "../../../design-system/assets/lock-in-symbol-1x1.png";
import { AppShell } from "./_components/app-shell";
import { MockProvider } from "./_components/mock-provider";
import "./globals.css";

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lock-In | Finish What You Start",
  description: "Put down a refundable deposit to stay committed and finish your course on time.",
  icons: { icon: { url: lockInSymbol.src, type: "image/png" } },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${figtree.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <MockProvider>
          <AppShell>{children}</AppShell>
        </MockProvider>
      </body>
    </html>
  );
}
