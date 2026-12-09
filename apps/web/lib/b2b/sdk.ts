import { type KeyObject, randomUUID } from "node:crypto";
import type { components } from "../generated/phase-a";
import {
  B2B_ATTESTATION_DOMAIN,
  B2B_ATTESTATION_VERSION,
  type B2bAttestationDecisionResponse,
  type B2bAttestationPayload,
  type B2bAttestationSubmissionRequest,
  deriveEd25519PublicKeyBase58,
  signB2bAttestation,
  validateB2bAttestationPayload,
  verifyB2bAttestationSignature,
} from "./attestation";

export type B2bApiErrorCode = components["schemas"]["Error"]["code"] | "NETWORK_ERROR";

export interface BuildAttestationInput {
  cluster: "devnet" | "localnet";
  decisionId?: string;
  commitmentAddress: string;
  learnerWallet: string;
  cohortAddress: string;
  cohortId: string;
  courseId: string;
  policyVersion: "v1" | "v2";
  rubricVersion: string;
  outcome: "PASS" | "PROVISIONAL_FAIL";
  reason: string;
  evaluatedAt: string;
  issuedAt?: string;
  expiresAt?: string;
  ttlSeconds?: number;
}

export interface SignedB2bAttestation extends B2bAttestationSubmissionRequest {
  canonicalHash: string;
}

export type B2bSubmitResult =
  | {
      ok: true;
      status: 200 | 201;
      attempts: number;
      data: B2bAttestationDecisionResponse;
    }
  | {
      ok: false;
      status: number;
      code: B2bApiErrorCode;
      message: string;
      attempts: number;
      retryable: boolean;
    };

export interface LockInB2bClientOptions {
  baseUrl: string;
  issuerId: string;
  privateKey: KeyObject | Uint8Array | string;
  internalApiKey?: string;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

const DEFAULT_TTL_SECONDS = 6 * 60 * 60;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 100;

function formatUtcSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface LockInB2bClient {
  readonly issuerId: string;
  readonly publicKey: string;
  buildAndSign(input: BuildAttestationInput): SignedB2bAttestation;
  verifyLocally(
    signed: B2bAttestationSubmissionRequest,
    publicKeyBase58?: string,
  ): boolean;
  submitSigned(signed: B2bAttestationSubmissionRequest): Promise<B2bSubmitResult>;
  submitResult(input: BuildAttestationInput): Promise<{
    signed: SignedB2bAttestation;
    result: B2bSubmitResult;
  }>;
}

/**
 * Thin internal B2B SDK client for signing and submitting completion attestations
 * to Lock-In (`POST /v1/internal/b2b/attestations`).
 *
 * Retry policy:
 * - Retries only transient `503` responses or network errors using the exact same
 *   signed payload and `decisionId`, relying on Lock-In's idempotent `200 REPLAYED`.
 * - Never retries deterministic `4xx` rejections (`400`, `401`, `403`, `409`, `422`).
 */
export function createLockInB2bClient(options: LockInB2bClientOptions): LockInB2bClient {
  const endpointUrl = `${options.baseUrl.replace(/\/+$/, "")}/v1/internal/b2b/attestations`;
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxRetries = Math.max(0, Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES));
  const retryDelayMs = Math.max(0, Math.floor(options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS));
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => new Date());
  const publicKey = deriveEd25519PublicKeyBase58(options.privateKey);

  function buildAndSign(input: BuildAttestationInput): SignedB2bAttestation {
    const nowDate = now();
    const issuedAt = input.issuedAt ?? formatUtcSeconds(nowDate);
    const ttlSeconds = input.ttlSeconds ?? DEFAULT_TTL_SECONDS;
    const expiresAt =
      input.expiresAt ??
      formatUtcSeconds(new Date(Date.parse(issuedAt) + ttlSeconds * 1000));

    const candidate: B2bAttestationPayload = {
      version: B2B_ATTESTATION_VERSION,
      domain: B2B_ATTESTATION_DOMAIN,
      cluster: input.cluster,
      issuerId: options.issuerId,
      decisionId: input.decisionId ?? randomUUID(),
      commitmentAddress: input.commitmentAddress,
      learnerWallet: input.learnerWallet,
      cohortAddress: input.cohortAddress,
      cohortId: input.cohortId,
      courseId: input.courseId,
      policyVersion: input.policyVersion,
      rubricVersion: input.rubricVersion,
      outcome: input.outcome,
      reason: input.reason,
      evaluatedAt: input.evaluatedAt,
      issuedAt,
      expiresAt,
    };

    const validated = validateB2bAttestationPayload(candidate);
    if (!validated.ok) {
      throw new Error(`Invalid B2B attestation payload: ${validated.message}`);
    }

    const { signature, canonicalHash } = signB2bAttestation(
      validated.value,
      options.privateKey,
    );
    return {
      attestation: validated.value,
      signature,
      canonicalHash,
    };
  }

  function verifyLocally(
    signed: B2bAttestationSubmissionRequest,
    publicKeyBase58: string = publicKey,
  ): boolean {
    const validated = validateB2bAttestationPayload(signed.attestation);
    if (!validated.ok) return false;
    return verifyB2bAttestationSignature(
      validated.value,
      signed.signature,
      publicKeyBase58,
    );
  }

  async function submitSigned(
    signed: B2bAttestationSubmissionRequest,
  ): Promise<B2bSubmitResult> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (options.internalApiKey) {
      headers["X-LockIn-Internal-Key"] = options.internalApiKey;
    }

    const requestBody = JSON.stringify({
      attestation: signed.attestation,
      signature: signed.signature,
    });

    const totalAttempts = maxRetries + 1;
    let lastError: B2bSubmitResult = {
      ok: false,
      status: 503,
      code: "TEMPORARILY_UNAVAILABLE",
      message: "Attestation submission failed.",
      attempts: 0,
      retryable: true,
    };

    for (let attempt = 1; attempt <= totalAttempts; attempt += 1) {
      try {
        const response = await fetchImpl(endpointUrl, {
          method: "POST",
          headers,
          body: requestBody,
        });

        let parsedBody: unknown = null;
        try {
          parsedBody = await response.json();
        } catch {
          parsedBody = null;
        }

        if (response.status === 200 || response.status === 201) {
          return {
            ok: true,
            status: response.status,
            attempts: attempt,
            data: parsedBody as B2bAttestationDecisionResponse,
          };
        }

        const errObj =
          parsedBody && typeof parsedBody === "object"
            ? (parsedBody as { code?: B2bApiErrorCode; message?: string })
            : {};
        const code: B2bApiErrorCode =
          errObj.code ??
          (response.status === 503 ? "TEMPORARILY_UNAVAILABLE" : "BAD_REQUEST");
        const message =
          errObj.message ?? `Request failed with HTTP ${response.status}.`;
        const retryable = response.status === 503;

        lastError = {
          ok: false,
          status: response.status,
          code,
          message,
          attempts: attempt,
          retryable,
        };

        if (!retryable || attempt === totalAttempts) {
          return lastError;
        }
      } catch (error) {
        lastError = {
          ok: false,
          status: 0,
          code: "NETWORK_ERROR",
          message: error instanceof Error ? error.message : String(error),
          attempts: attempt,
          retryable: true,
        };
        if (attempt === totalAttempts) {
          return lastError;
        }
      }

      if (retryDelayMs > 0) {
        await sleep(retryDelayMs * attempt);
      }
    }

    return lastError;
  }

  async function submitResult(input: BuildAttestationInput) {
    const signed = buildAndSign(input);
    const result = await submitSigned(signed);
    return { signed, result };
  }

  return {
    issuerId: options.issuerId,
    publicKey,
    buildAndSign,
    verifyLocally,
    submitSigned,
    submitResult,
  };
}
