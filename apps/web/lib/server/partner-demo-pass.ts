import { Connection } from "@solana/web3.js";
import { type NextRequest, NextResponse } from "next/server";
import { deriveEd25519PublicKeyBase58, isValidB2bIssuerId } from "../b2b/attestation";
import { createLockInB2bClient } from "../b2b/sdk";
import {
  type B2bVerifierDeps,
  buildDefaultLiveB2bDeps,
  verifyAndRecordB2bAttestation,
} from "./b2b-verifier";
import { getServerConfig } from "./config";
import { isValidSolanaPublicKey, toRfc3339Seconds } from "./crypto";
import { apiError, apiJson } from "./http";
import { type PartnerRouteDeps, loadPartnerDeps, requireActivePartnerOrganization } from "./partner-console";

const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

interface DemoPassConfig {
  issuerId: string;
  email: string;
  policy: string;
  wallets: string[];
  signingSeed: Uint8Array;
}

interface DemoPassDeps {
  config: DemoPassConfig;
  partner: PartnerRouteDeps;
  verifier: B2bVerifierDeps;
  verifyDevnet(): Promise<boolean>;
}

function loadDemoPassDeps(): DemoPassDeps | null {
  const config = getServerConfig();
  if (config.mode !== "live" || config.cluster !== "devnet") return null;
  const raw = process.env.LOCKIN_DEVNET_DEMO_PASS_JSON;
  if (!raw) return null;
  const parsed = JSON.parse(raw) as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== "object") return null;

  const { issuerId, email, policy, wallets, signingSeedHex, expiresAt } = parsed;
  if (
    !isValidB2bIssuerId(issuerId) || typeof email !== "string" || !email ||
    !isValidSolanaPublicKey(policy) || policy !== config.cohortAddress ||
    !Array.isArray(wallets) || wallets.length === 0 || wallets.length > 10 ||
    !wallets.every(isValidSolanaPublicKey) ||
    typeof expiresAt !== "string" || !(Date.parse(expiresAt) > Date.now()) ||
    typeof signingSeedHex !== "string" || !/^[a-f0-9]{64}$/i.test(signingSeedHex)
  ) return null;

  const partner = loadPartnerDeps();
  const verifier = buildDefaultLiveB2bDeps();
  if (!partner || !verifier) return null;
  return {
    config: { issuerId, email, policy, wallets: [...new Set(wallets)], signingSeed: Buffer.from(signingSeedHex, "hex") },
    partner, verifier,
    async verifyDevnet() {
      return await new Connection(config.rpcUrl, "confirmed").getGenesisHash() === DEVNET_GENESIS_HASH;
    },
  };
}

function unavailable() {
  return apiError(404, "DEMO_PASS_UNAVAILABLE", "Send PASS is unavailable for this account.");
}

export async function respondToPartnerDemoPass(request: NextRequest, injected?: DemoPassDeps) {
  try {
    const deps = injected ?? loadDemoPassDeps();
    if (deps?.verifier.cluster !== "devnet" || deps.partner.cluster !== "devnet") return unavailable();

    const { config, partner, verifier } = deps;
    const actor = await requireActivePartnerOrganization(request, partner);
    if (actor instanceof NextResponse) return actor;
    if (actor.org.issuerId !== config.issuerId || actor.email !== config.email) return unavailable();

    if (
      !actor.org.hasApiKey || !actor.org.allowedClusters.includes("devnet") ||
      !actor.org.allowedCohortAddresses.includes(config.policy) ||
      deriveEd25519PublicKeyBase58(config.signingSeed) !== actor.org.signingPublicKey
    ) return unavailable();
    if (request.method === "GET") return apiJson({ wallets: config.wallets });

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Object.keys(body).length !== 1 ||
        !("wallet" in body) || !isValidSolanaPublicKey(body.wallet) || !config.wallets.includes(body.wallet)) {
      return apiError(400, "BAD_REQUEST", "Select one of the configured demo wallets.");
    }
    const wallet = body.wallet;
    if (!await partner.rateLimiter.hit(`partner:demo-pass:${config.issuerId}`, 6, 60)) {
      return apiError(429, "RATE_LIMITED", "Wait a minute before sending another demo result.");
    }
    if (!await deps.verifyDevnet()) return unavailable();

    const { chainClient } = verifier;
    const [cohort, { commitment }, chainNow] = await Promise.all([
      chainClient.getCohort(config.policy),
      chainClient.getPermitAndCommitment(config.policy, wallet, true),
      chainClient.getChainUnixTime(),
    ]);
    const courseId = verifier.resolveApprovedCourseIdForCohort(config.policy);
    if (!cohort?.openCourse || !courseId) return unavailable();
    if (commitment?.state !== "ACTIVE" || commitment.withdrawnAt !== null ||
        chainNow < commitment.lockedAt || chainNow >= commitment.cutoffAt) {
      return apiError(409, "COMMITMENT_NOT_ACTIVE", "This wallet needs an active Devnet deposit before its cutoff.");
    }

    const signer = createLockInB2bClient({
      baseUrl: partner.protocolOrigin, issuerId: config.issuerId, privateKey: config.signingSeed,
      now: verifier.now,
    });
    const { attestation, signature } = signer.buildAndSign({
      cluster: "devnet",
      commitmentAddress: commitment.address,
      learnerWallet: wallet,
      cohortAddress: config.policy,
      cohortId: cohort.cohortId,
      courseId,
      policyVersion: cohort.policyVersion ?? "v1",
      rubricVersion: cohort.rubricVersion,
      outcome: "PASS",
      reason: "Completed the Lock-In Devnet rehearsal exercise.",
      evaluatedAt: toRfc3339Seconds(chainNow),
    });
    const result = await verifyAndRecordB2bAttestation({ attestation, signature }, verifier);
    return result.ok ? apiJson(result.body, result.status) : apiError(result.status, result.code, result.message);
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "The demo result could not be sent. Try again.");
  }
}
