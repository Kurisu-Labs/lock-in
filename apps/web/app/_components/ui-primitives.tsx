"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatDayAndTime,
  formatDurationFriendly,
  formatRelativeTime,
  formatUtcDayAndTime,
} from "../../lib/format";
import { type Cohort, SIM_REFERENCE_NOW } from "../../lib/policy";
import { CheckCircleIcon, CopyIcon } from "./icons";
import { useMockApp } from "./mock-provider";

interface DeadlineValueProps {
  iso: string;
  showRemaining?: boolean;
}

export function DeadlineValue({ iso, showRemaining = false }: DeadlineValueProps) {
  const { mode } = useMockApp();
  const [local, setLocal] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<string | null>(() =>
    showRemaining && mode === "mock" ? formatRelativeTime(iso, SIM_REFERENCE_NOW) : null,
  );

  useEffect(() => {
    setLocal(formatDayAndTime(iso));
    if (showRemaining) {
      setRemaining(
        formatRelativeTime(iso, mode === "mock" ? SIM_REFERENCE_NOW : undefined),
      );
    } else {
      setRemaining(null);
    }
  }, [iso, mode, showRemaining]);

  const utcLabel = formatUtcDayAndTime(iso);

  return (
    <span className="deadline-value" title={utcLabel}>
      <span className="money">{local ?? utcLabel}</span>
      {remaining && <span className="deadline-remaining">({remaining})</span>}
    </span>
  );
}

export function CourseSubmissionDeadline({ cohort, cutoffAt }: { cohort: Cohort; cutoffAt?: string }) {
  if (cohort.selfPaced) {
    if (cutoffAt) return <DeadlineValue iso={cutoffAt} showRemaining />;
    return <>{formatDurationFriendly(cohort.selfPaced.courseDurationSeconds)} after you lock</>;
  }
  return <DeadlineValue iso={cohort.courseDeadlineAt} showRemaining />;
}

interface CopyButtonProps {
  value: string;
  label: string;
}

export function CopyButton({ value, label }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      className="icon-btn"
      onClick={handleCopy}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
    >
      {copied ? <CheckCircleIcon width={16} height={16} /> : <CopyIcon width={16} height={16} />}
      <span className="sr-only">{copied ? "Copied" : `Copy ${label}`}</span>
    </button>
  );
}
