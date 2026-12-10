import type { components } from "../../web/lib/generated/phase-a";

type Schemas = components["schemas"];
export type AdminIdentity = Schemas["AdminIdentity"];
export type AdminRole = AdminIdentity["roles"][number];
export type AdminReviewItem = Schemas["AdminReviewItem"];
export type AdminReviewAction = Schemas["AdminReviewAction"];
export type AdminReviewQueue = Schemas["AdminReviewQueue"];
export type AdminIssuerAction = Schemas["AdminIssuerAction"]["action"];
export type AdminProtocolOverview = Schemas["AdminProtocolOverview"];

type AdminResponse<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

async function request<T>(path: string, init?: RequestInit): Promise<AdminResponse<T>> {
  try {
    const response = await fetch(`/v1/admin${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });

    if (response.status === 204) return { ok: true, data: undefined as T };
    const payload = await response.json().catch(() => null);
    if (response.ok && payload !== null) return { ok: true, data: payload as T };
    return {
      ok: false,
      status: response.status,
      message: typeof payload?.message === "string"
        ? payload.message
        : "Could not reach the admin API. Try again.",
    };
  } catch {
    return { ok: false, status: 0, message: "Could not reach the admin API. Try again." };
  }
}

function post<T>(path: string, payload: object) {
  return request<T>(path, { method: "POST", body: JSON.stringify(payload) });
}

export const adminApi = {
  me: () => request<AdminIdentity>("/me"),
  challenge: (wallet: string) => post<Schemas["WalletChallenge"]>("/auth/challenge", { wallet }),
  signIn: (challengeId: string, signature: string) =>
    post<AdminIdentity>("/auth/session", { challengeId, signature }),
  signOut: () => request<void>("/auth/session", { method: "DELETE" }),
  reviews: (cursor?: string) => request<AdminReviewQueue>(
    cursor ? `/learn/reviews?cursor=${encodeURIComponent(cursor)}` : "/learn/reviews",
  ),
  review: (wallet: string, action: AdminReviewAction, reason: string, submissionId?: string) =>
    post<{ status: "APPLIED" | "QUEUED" }>(
      `/learn/reviews/${encodeURIComponent(wallet)}/actions`, { action, reason, submissionId },
    ),
  issuerAction: (issuerId: string, action: AdminIssuerAction, reason?: string) =>
    post<{ status: "APPLIED" }>(
      `/protocol/issuers/${encodeURIComponent(issuerId)}/actions`, { action, reason },
    ),
  overview: () => request<AdminProtocolOverview>("/protocol/overview"),
};
