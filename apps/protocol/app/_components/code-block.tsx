"use client";

import { useEffect, useRef, useState } from "react";

interface CodeBlockProps {
  label: string;
  code: string;
  copyable?: boolean;
}

export function CodeBlock({ label, code, copyable = false }: CodeBlockProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    timer.current = window.setTimeout(() => setStatus("idle"), 2000);
  };

  return (
    <div className="code-block">
      <div className="code-head">
        <span>{label}</span>
        {copyable && (
          <button type="button" className="copy-btn" onClick={copy}>
            {status === "copied" ? "Copied" : status === "failed" ? "Copy failed" : "Copy"}
          </button>
        )}
      </div>
      <pre>
        <code>{code}</code>
      </pre>
      <span className="sr-only" role="status">
        {status === "copied" ? "Copied to clipboard" : status === "failed" ? "Could not copy" : ""}
      </span>
    </div>
  );
}
