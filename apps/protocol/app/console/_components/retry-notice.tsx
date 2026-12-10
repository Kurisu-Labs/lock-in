"use client";

function AlertIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  );
}

export function RetryNotice({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="callout callout-warn" role="alert">
      <AlertIcon />
      <div className="stack-sm">
        <p className="callout-title">{title}</p>
        <p>
          {message}
          {/nothing has changed/i.test(message) ? "" : " Nothing in your results has changed."}
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
