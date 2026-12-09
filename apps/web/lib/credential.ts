import httpFixtures from "../../../contracts/fixtures/http.json";
import type { ApiResponse } from "./client/api";
import type { components } from "./generated/phase-a";

export type CompletionCredential = components["schemas"]["CompletionCredential"];
export type ProofCredentialStatusResponse = components["schemas"]["ProofCredentialStatusResponse"];
export type IssueCredentialResponse = components["schemas"]["IssueCredentialResponse"];

export type CredentialPanelState =
  | { kind: "loading" }
  | { kind: "not_issued"; commitmentAddress: string }
  | {
      kind: "issued";
      commitmentAddress: string;
      credential: CompletionCredential;
      notice: string | null;
    }
  | { kind: "unavailable"; message: string };

export const ON_CHAIN_CREDENTIAL_FIELDS: readonly string[] = [
  "Course title and course UUID",
  "Approved cohort policy PDA and Commitment PDA",
  "Confirmed PASS timestamp (UTC) and baseline level (PASS)",
  "Your recipient wallet address and Lock-In issuer address",
];

export const EXCLUDED_PRIVATE_CREDENTIAL_FIELDS: readonly string[] = [
  "Raw quiz scores, individual answers, and retake count",
  "Project or artifact URLs and submission files",
  "Reviewer notes, provisional-fail history, or appeal arguments",
];

export function mapProofCredentialStatusResponse(
  response: ApiResponse<ProofCredentialStatusResponse>,
): CredentialPanelState {
  if (response.ok) {
    if (response.data.status === "ISSUED") {
      return {
        kind: "issued",
        commitmentAddress: response.data.commitmentAddress,
        credential: response.data.credential,
        notice: null,
      };
    }
    return {
      kind: "not_issued",
      commitmentAddress: response.data.commitmentAddress,
    };
  }

  return {
    kind: "unavailable",
    message: response.error.message || "Completion credential status is temporarily unavailable.",
  };
}

export type CredentialIssueOutcome =
  | { ok: true; alreadyIssued: boolean; credential: CompletionCredential; notice: string }
  | { ok: false; status: number; code: components["schemas"]["Error"]["code"]; message: string };

export function mapIssueCredentialResponse(
  response: ApiResponse<IssueCredentialResponse>,
): CredentialIssueOutcome {
  if (response.ok) {
    return {
      ok: true,
      alreadyIssued: response.data.alreadyIssued,
      credential: response.data.credential,
      notice: response.data.alreadyIssued
        ? "Existing on-chain credential verified. No duplicate token was minted."
        : "Non-transferable Devnet credential minted and verified on-chain.",
    };
  }

  return {
    ok: false,
    status: response.status,
    code: response.error.code,
    message: response.error.message,
  };
}

export function buildMockInitialCredentialState(params: {
  proofId: string;
  commitmentAddress: string;
  policyAddress: string;
  courseId: string;
  courseTitle: string;
  learnerWallet: string;
  finalizedAt: string;
}): CredentialPanelState {
  // Demo flow 3: /verify/mock-appeal-pass starts already issued so reviewers can inspect an
  // already-minted credential immediately, while the primary PASS proof starts opt-in eligible.
  if (params.proofId === "mock-appeal-pass") {
    const fixture = httpFixtures.proofCredentialIssued.response.body.credential as CompletionCredential;
    return {
      kind: "issued",
      commitmentAddress: params.commitmentAddress,
      credential: {
        ...fixture,
        commitmentAddress: params.commitmentAddress,
        policyAddress: params.policyAddress,
        courseId: params.courseId,
        courseTitle: params.courseTitle,
        recipientWallet: params.learnerWallet,
        passedAt: params.finalizedAt,
      },
      notice: null,
    };
  }

  return {
    kind: "not_issued",
    commitmentAddress: params.commitmentAddress,
  };
}

export function buildMockIssuedCredential(params: {
  commitmentAddress: string;
  policyAddress: string;
  courseId: string;
  courseTitle: string;
  learnerWallet: string;
  finalizedAt: string;
}): CompletionCredential {
  const fixture = httpFixtures.proofCredentialIssued.response.body.credential as CompletionCredential;
  return {
    ...fixture,
    commitmentAddress: params.commitmentAddress,
    policyAddress: params.policyAddress,
    courseId: params.courseId,
    courseTitle: params.courseTitle,
    recipientWallet: params.learnerWallet,
    passedAt: params.finalizedAt,
    nonTransferableVerified: true,
  };
}
