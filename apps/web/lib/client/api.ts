import type { components } from "../generated/phase-a";

export type ApiResponse<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: components["schemas"]["Error"] };

async function parseJsonResponse<T>(response: Response): Promise<ApiResponse<T>> {
  const status = response.status;
  try {
    const payload = (await response.json()) as unknown;
    if (response.ok) {
      return { ok: true, status, data: payload as T };
    }
    const err = payload as Partial<components["schemas"]["Error"]>;
    return {
      ok: false,
      status,
      error: {
        code: err.code ?? "TEMPORARILY_UNAVAILABLE",
        message: err.message ?? "Request failed. Please try again.",
      },
    };
  } catch {
    return {
      ok: false,
      status,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Received an invalid response from the server.",
      },
    };
  }
}

export async function apiGetCourse(): Promise<ApiResponse<components["schemas"]["Course"]>> {
  try {
    const res = await fetch("/v1/course", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseJsonResponse<components["schemas"]["Course"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Could not reach the server. Please try again.",
      },
    };
  }
}

export async function apiCreateChallenge(
  wallet: string,
): Promise<ApiResponse<components["schemas"]["WalletChallenge"]>> {
  try {
    const res = await fetch("/v1/auth/challenge", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wallet }),
    });
    return parseJsonResponse<components["schemas"]["WalletChallenge"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Could not reach the sign-in service.",
      },
    };
  }
}

export async function apiCreateSession(
  challengeId: string,
  signature: string,
): Promise<ApiResponse<{ wallet: string }>> {
  try {
    const res = await fetch("/v1/auth/session", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId, signature }),
    });
    return parseJsonResponse<{ wallet: string }>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Could not complete sign-in right now.",
      },
    };
  }
}

export async function apiDeleteSession(): Promise<boolean> {
  try {
    const res = await fetch("/v1/auth/session", {
      method: "DELETE",
      credentials: "same-origin",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function apiGetMyCommitment(): Promise<
  ApiResponse<components["schemas"]["MyCommitment"]>
> {
  try {
    const res = await fetch("/v1/me/commitment", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseJsonResponse<components["schemas"]["MyCommitment"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Devnet state is temporarily unavailable.",
      },
    };
  }
}

export async function apiGetLearningPath(): Promise<
  ApiResponse<components["schemas"]["LearningPathResponse"]>
> {
  try {
    const res = await fetch("/v1/learning-path", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseJsonResponse<components["schemas"]["LearningPathResponse"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Course progress is temporarily unavailable.",
      },
    };
  }
}

export async function apiGetCourseLab(
  slug: string,
): Promise<ApiResponse<components["schemas"]["CourseLabResponse"]>> {
  try {
    const res = await fetch(`/v1/courses/${encodeURIComponent(slug)}/lab`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseJsonResponse<components["schemas"]["CourseLabResponse"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Lab access is temporarily unavailable.",
      },
    };
  }
}

export async function apiGetProofCredential(
  id: string,
): Promise<ApiResponse<components["schemas"]["ProofCredentialStatusResponse"]>> {
  try {
    const res = await fetch(`/v1/proofs/${encodeURIComponent(id)}/credential`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseJsonResponse<components["schemas"]["ProofCredentialStatusResponse"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Completion credential status is temporarily unavailable.",
      },
    };
  }
}

export async function apiIssueMyCredential(
  commitmentAddress: string,
): Promise<ApiResponse<components["schemas"]["IssueCredentialResponse"]>> {
  try {
    const res = await fetch("/v1/me/credentials", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ commitmentAddress }),
    });
    return parseJsonResponse<components["schemas"]["IssueCredentialResponse"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Could not reach Solana Devnet to mint your credential. Please retry.",
      },
    };
  }
}

export async function apiGetChallengeEligibility(): Promise<
  ApiResponse<components["schemas"]["ChallengeEligibilityResponse"]>
> {
  try {
    const res = await fetch("/v1/reputation/challenge", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseJsonResponse<components["schemas"]["ChallengeEligibilityResponse"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Challenge eligibility is temporarily unavailable.",
      },
    };
  }
}

export async function apiGetChallengeContent(
  slug: string,
): Promise<ApiResponse<components["schemas"]["ChallengeContentResponse"]>> {
  try {
    const res = await fetch(`/v1/challenges/${encodeURIComponent(slug)}`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    return parseJsonResponse<components["schemas"]["ChallengeContentResponse"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Challenge content is temporarily unavailable.",
      },
    };
  }
}

export async function apiSubmitWork(
  idempotencyKey: string,
  body: components["schemas"]["SubmissionRequest"],
): Promise<ApiResponse<components["schemas"]["SubmissionReceipt"]>> {
  try {
    const res = await fetch("/v1/me/submissions", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(body),
    });
    return parseJsonResponse<components["schemas"]["SubmissionReceipt"]>(res);
  } catch {
    return {
      ok: false,
      status: 503,
      error: {
        code: "TEMPORARILY_UNAVAILABLE",
        message: "Could not reach the server. Your answers are preserved—please retry.",
      },
    };
  }
}
