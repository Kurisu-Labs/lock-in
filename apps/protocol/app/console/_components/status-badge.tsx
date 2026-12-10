import { STATUS_LABEL, type TxStatus } from "../../../lib/console-api";

function StatusIcon({ status }: { status: TxStatus }) {
  if (status === "CONFIRMED") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m5 12 5 5 9-10" />
      </svg>
    );
  }
  if (status === "FAILED") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </svg>
  );
}

const TONE: Record<TxStatus, string> = {
  PENDING: "tag-warn",
  CONFIRMED: "tag-ok",
  FAILED: "tag-fail",
};

export function StatusBadge({ status }: { status: TxStatus }) {
  return (
    <span className={`tag ${TONE[status]}`}>
      <StatusIcon status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}
