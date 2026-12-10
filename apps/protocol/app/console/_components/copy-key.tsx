"use client";

import { useEffect, useRef, useState } from "react";
import { shortKey } from "../../../lib/console-api";

export function CopyKey({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    timer.current = window.setTimeout(() => setCopied("idle"), 2000);
  }

  return (
    <span className="copy-key">
      <span className="mono" title={value}>
        {shortKey(value)}
      </span>
      <button
        type="button"
        className="copy-key-btn"
        onClick={copy}
        aria-label={`Copy ${label} ${value}`}
      >
        {copied === "copied" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy"}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied === "copied" ? "Copied" : ""}
      </span>
    </span>
  );
}
