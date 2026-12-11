// Browser client for Learn's partner API, reached through this app's /v1/partner rewrite.

export type TxStatus = "PENDING" | "CONFIRMED" | "FAILED";
export type ExecutionErrorCode =
  | "COMMITMENT_NOT_ACTIVE"
  | "REVIEW_WINDOW_EXPIRED"
  | "VERIFIER_MISMATCH"
  | "CHAIN_REJECTED"
  | "RETRY_EXHAUSTED";

export interface PartnerSetupState {
  hasSigningKey: boolean;
  signingPublicKey: string | null;
  hasApiKey: boolean;
  apiKeyPrefix: string | null;
  hasPolicy: boolean;
  isComplete: boolean;
}

export interface PartnerMe {
  issuerId: string;
  label: string;
  email?: string | null;
  description?: string | null;
  websiteUrl?: string | null;
  rejectionReason?: string | null;
  status: "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "REVOKED";
  cluster: "devnet";
  cohortAddresses: string[];
  courseIds: string[];
  setup?: PartnerSetupState;
}

export interface ResultListItem {
  decisionId: string;
  learnerWallet: string;
  courseId: string;
  cohortAddress: string;
  outcome: "PASS" | "PROVISIONAL_FAIL";
  txStatus: TxStatus;
  errorCode: ExecutionErrorCode | null;
  recordedAt: string;
  updatedAt: string;
}

export interface ResultList {
  items: ResultListItem[];
  nextCursor: string | null;
  counts: { all: number; PENDING: number; CONFIRMED: number; FAILED: number };
}

export interface ResultAttestation extends ResultListItem {
  issuerId: string;
  reviewDecisionId: string;
  commitmentAddress: string;
  cohortId: string;
  policyVersion: "v1" | "v2";
  action: "RECORD_PASS" | "RECORD_PROVISIONAL_FAIL";
  reason: string;
  txSignature: string | null;
  errorMessage: string | null;
  canonicalHash: string;
  evaluatedAt: string;
  confirmedAt: string | null;
}

export interface CommitmentView {
  address: string;
  state: "ACTIVE" | "PROVISIONAL_FAIL" | "APPEALED" | "FINAL" | "SETTLED";
  outcome: "PASS" | "FAIL" | "CANCELLED" | null;
  principal: string;
  funds: { refund: string; slash: string } | null;
  fixedReward: { amount: string; status: "RESERVED" | "PAID" | "RELEASED" } | null;
  cutoffAt: string;
  reviewDueAt: string;
  finalizedAt: string | null;
  settledAt: string | null;
  explorer: { commitment: string; decisionTx: string | null };
}

export interface ResultDetail {
  attestation: ResultAttestation;
  commitment: CommitmentView | null;
}

export type ApiOutcome<T> =
  | { kind: "ok"; data: T }
  | { kind: "unauthenticated" }
  | { kind: "not-found" }
  | { kind: "error"; status: number; code: string; message: string };

async function call<T>(path: string, init?: RequestInit): Promise<ApiOutcome<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers },
    });
  } catch {
    return {
      kind: "error",
      status: 0,
      code: "NETWORK",
      message: "The console could not reach Lock-In. Check your connection.",
    };
  }
  if (response.status === 204) return { kind: "ok", data: undefined as T };
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // A proxy error page or an unconfigured rewrite returns non-JSON.
  }
  if (response.ok) return { kind: "ok", data: body as T };
  if (response.status === 401 && init?.method !== "POST") return { kind: "unauthenticated" };
  if (response.status === 404 && body && (body as { code?: string }).code === "ATTESTATION_NOT_FOUND") {
    return { kind: "not-found" };
  }
  const error = (body ?? {}) as { code?: string; message?: string };
  return {
    kind: "error",
    status: response.status,
    code: error.code ?? "UNAVAILABLE",
    message:
      error.message ??
      (response.status === 404
        ? "The partner API is not connected to this site yet."
        : "Lock-In is temporarily unavailable."),
  };
}

export const consoleApi = {
  registerAccount(input: {
    email: string;
    password: string;
    organizationName: string;
    description?: string;
    websiteUrl?: string;
  }) {
    return call<{
      issuerId: string;
      organizationName: string;
      email: string;
      status: "PENDING_APPROVAL";
    }>("/v1/partner/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
  loginWithEmail(email: string, password: string) {
    return call<{ issuerId: string; email: string }>("/v1/partner/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  updateSigningKey(signingPublicKey: string) {
    return call<PartnerMe>("/v1/partner/setup/credentials", {
      method: "PATCH",
      body: JSON.stringify({ signingPublicKey }),
    });
  },
  rotateApiKey() {
    return call<{ apiKey: string; apiKeyPrefix: string; rotatedAt: string }>(
      "/v1/partner/setup/api-key",
      { method: "POST" },
    );
  },
  updatePolicyScope(input: {
    cohortAddress: string;
    courseId: string;
    policyVersion?: "v1" | "v2";
  }) {
    return call<PartnerMe>("/v1/partner/setup/policy", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },
  challenge(issuerId: string, publicKey: string) {
    return call<{ challengeId: string; message: string; expiresAt: string }>(
      "/v1/partner/auth/challenge",
      { method: "POST", body: JSON.stringify({ issuerId, publicKey }) },
    );
  },
  createSession(challengeId: string, signature: string) {
    return call<{ issuerId: string }>("/v1/partner/auth/session", {
      method: "POST",
      body: JSON.stringify({ challengeId, signature }),
    });
  },
  signOut() {
    return call<void>("/v1/partner/auth/session", { method: "DELETE" });
  },
  me() {
    return call<PartnerMe>("/v1/partner/me");
  },
  list(params: { status?: TxStatus | null; cursor?: string | null; limit?: number }) {
    const query = new URLSearchParams();
    if (params.status) query.set("status", params.status);
    if (params.cursor) query.set("cursor", params.cursor);
    if (params.limit) query.set("limit", String(params.limit));
    const suffix = query.toString();
    return call<ResultList>(`/v1/partner/attestations${suffix ? `?${suffix}` : ""}`);
  },
  demoPassOptions() {
    return call<{ wallets: string[] }>("/v1/partner/demo-pass");
  },
  sendDemoPass(wallet: string) {
    return call<{ decisionId: string }>("/v1/partner/demo-pass", {
      method: "POST",
      body: JSON.stringify({ wallet }),
    });
  },
  detail(decisionId: string) {
    return call<ResultDetail>(`/v1/partner/attestations/${encodeURIComponent(decisionId)}`);
  },
};

/** Only same-app console paths are allowed as post-sign-in destinations. */
export function safeConsolePath(raw: string | null): string {
  if (!raw?.startsWith("/console") || raw.includes("\\")) {
    return "/console";
  }
  if (raw.startsWith("/console/sign-in")) return "/console";
  return raw;
}

export function signInPath(returnTo: string): string {
  return `/console/sign-in?next=${encodeURIComponent(safeConsolePath(returnTo))}`;
}

export function parseStatusFilter(raw: string | null): TxStatus | null {
  return raw === "PENDING" || raw === "CONFIRMED" || raw === "FAILED" ? raw : null;
}

const USDC_DECIMALS = 6;

export function formatTestUsdc(raw: string): string {
  const value = BigInt(raw);
  const unit = BigInt(10 ** USDC_DECIMALS);
  const whole = value / unit;
  const fraction = (value % unit).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return `${whole.toLocaleString("en-US")}${fraction ? `.${fraction}` : ""} Test USDC`;
}

export function shortKey(value: string): string {
  return value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value;
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

/** Compact local time for table cells; the table notes the time zone once. */
export function formatShortTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function localTimeZoneName(): string {
  const part = new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" })
    .formatToParts(new Date())
    .find((entry) => entry.type === "timeZoneName");
  return part?.value ?? "local time";
}

export const STATUS_LABEL: Record<TxStatus, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  FAILED: "Failed",
};

export const OUTCOME_LABEL: Record<ResultListItem["outcome"], string> = {
  PASS: "Pass",
  PROVISIONAL_FAIL: "Fail",
};

export const ERROR_LABEL: Record<ExecutionErrorCode, string> = {
  COMMITMENT_NOT_ACTIVE: "Commitment was no longer active",
  REVIEW_WINDOW_EXPIRED: "Review window closed first",
  VERIFIER_MISMATCH: "Verifier key did not match",
  CHAIN_REJECTED: "Rejected by the program",
  RETRY_EXHAUSTED: "Could not confirm after retries",
};
