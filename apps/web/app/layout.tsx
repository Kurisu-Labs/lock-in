import type { Metadata } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import lockInSymbol from "../../../design-system/assets/lock-in-symbol-1x1.png";
import { AppShell } from "./_components/app-shell";
import { MockProvider } from "./_components/mock-provider";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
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

// Pre-paint theme selection prevents a light flash when dark mode is stored or preferred.
const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("lockin_theme");var d=s?s==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d){document.documentElement.dataset.theme="dark";}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script id="lockin-theme-init">{THEME_INIT_SCRIPT}</script>
      </head>
      <body>
        <MockProvider>
          <AppShell>{children}</AppShell>
        </MockProvider>
      </body>
    </html>
  );
}
