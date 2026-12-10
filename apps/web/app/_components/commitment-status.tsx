import type { ReactNode } from "react";
import type { Commitment } from "../../lib/policy";
import {
  AlertIcon,
  CheckCircleIcon,
  ClockIcon,
  CrossCircleIcon,
  FlagIcon,
  InfoIcon,
  LockIcon,
  ScaleIcon,
} from "./icons";

export type StatusTone = "success" | "info" | "warning" | "danger" | "neutral";

export interface StatusView {
  label: string;
  tone: StatusTone;
  icon: ReactNode;
}

const ICON_SIZE = { width: 14, height: 14 };

/** Learner-facing status name for a commitment (DESIGN.md 9.4). */
export function commitmentStatus(commitment: Commitment): StatusView {
  if (commitment.state === "ACTIVE") {
    if (commitment.withdrawnAt !== null) {
      return { label: "Waiting for review", tone: "info", icon: <ScaleIcon {...ICON_SIZE} /> };
    }
    return { label: "In progress", tone: "info", icon: <ClockIcon {...ICON_SIZE} /> };
  }
  if (commitment.state === "PROVISIONAL_FAIL") {
    return { label: "Not passed yet", tone: "warning", icon: <AlertIcon {...ICON_SIZE} /> };
  }
  if (commitment.state === "APPEALED") {
    return { label: "Under appeal", tone: "warning", icon: <FlagIcon {...ICON_SIZE} /> };
  }
  if (commitment.outcome === "PASS") {
    return {
      label: commitment.state === "SETTLED" ? "Passed · Settled" : "Passed",
      tone: "success",
      icon: <CheckCircleIcon {...ICON_SIZE} />,
    };
  }
  if (commitment.outcome === "FAIL") {
    return {
      label: commitment.state === "SETTLED" ? "Not passed · Settled" : "Not passed",
      tone: "danger",
      icon: <CrossCircleIcon {...ICON_SIZE} />,
    };
  }
  if (commitment.outcome === "CANCELLED") {
    return { label: "Cancelled", tone: "neutral", icon: <InfoIcon {...ICON_SIZE} /> };
  }
  return { label: "Locked", tone: "info", icon: <LockIcon {...ICON_SIZE} /> };
}

export function StatusChip({ status }: { status: StatusView }) {
  return (
    <span className={`status-badge status-badge-${status.tone}`}>
      {status.icon}
      <span>{status.label}</span>
    </span>
  );
}
