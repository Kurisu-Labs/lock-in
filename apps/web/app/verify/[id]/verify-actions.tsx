"use client";

import { useState } from "react";

export function VerifyActions({ proofId }: { proofId: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    try {
      const url = `${window.location.origin}/verify/${encodeURIComponent(proofId)}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="action-row no-print">
      <button type="button" className="btn btn-primary" onClick={() => window.print()}>
        Print / Save as PDF
      </button>
      <button type="button" className="btn btn-secondary" onClick={handleCopyLink}>
        {copied ? "Link copied" : "Copy verification link"}
      </button>
    </div>
  );
}
