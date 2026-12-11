import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import { deriveEd25519PublicKeyBase58 } from "../lib/b2b/attestation";
import {
  type B2bVerifierDeps,
  MemoryB2bAttestationStore,
  MemoryB2bIssuerRegistry,
  respondToB2bAttestation,
  respondToB2bAttestationStatus,
  verifyPerIssuerB2bApiKey,
} from "../lib/server/b2b-verifier";
import { MemoryRateLimitStore } from "../lib/server/http";
import { respondToPartnerDemoPass } from "../lib/server/partner-demo-pass";
import {
  MemoryPartnerConsoleStore,
  type PartnerRouteDeps,
  respondToPartnerAttestationList,
  respondToPartnerMe,
} from "../lib/server/partner-console";
import {
  respondToPartnerRegister,
  respondToPartnerRotateApiKey,
  respondToPartnerUpdatePolicy,
  respondToPartnerUpdateSigningKey,
} from "../lib/server/partner-onboarding";
import type { ChainClient } from "../lib/server/solana";
import { FakeChainClient, createActiveCommitment, createTestCohortAndConfig, createTestWallet } from "./helpers";

const DUMMY_CHAIN: ChainClient = {
  async getCohort() {
    return null;
  },
  async getPermitAndCommitment() {
    return { hasPermit: false, commitment: null };
  },
  async getChainUnixTime() {
    return Math.floor(Date.parse("2027-01-14T12:10:00Z") / 1000);
  },
};

function createHarness() {
  const store = new MemoryPartnerConsoleStore();
  const deps: PartnerRouteDeps = {
    store,
    registry: new MemoryB2bIssuerRegistry([]),
    rateLimiter: new MemoryRateLimitStore(),
    chainClient: DUMMY_CHAIN,
    protocolOrigin: "http://localhost:3001",
    cluster: "devnet",
    sessionSecret: "test-onboarding-session-secret-2026",
    now: () => new Date("2027-01-14T12:10:00Z"),
  };
  return { store, deps };
}

test("Partner registration creates PENDING_APPROVAL organization, blocks setup/results until approved, then unlocks 3-step setup", async () => {
  const { store, deps } = createHarness();

  // 1. Register new business -> 201 PENDING_APPROVAL + session cookie
  const regRes = await respondToPartnerRegister(
    new NextRequest("http://localhost:3001/v1/partner/auth/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
      },
      body: JSON.stringify({
        email: "founder@acme-academy.dev",
        password: "acme-password-2026",
        organizationName: "Acme Academy",
        description: "Cohort-based Solana bootcamp.",
        websiteUrl: "https://acme-academy.dev",
      }),
    }),
    deps,
  );
  assert.equal(regRes.status, 201);
  const regCookie = regRes.headers.get("set-cookie");
  assert(regCookie);
  const sessionCookie = regCookie.split(";")[0];
  const regBody = (await regRes.json()) as {
    issuerId: string;
    organizationName: string;
    email: string;
    status: string;
  };
  assert.equal(regBody.issuerId, "acme-academy");
  assert.equal(regBody.status, "PENDING_APPROVAL");

  // Duplicate email -> 409 EMAIL_ALREADY_REGISTERED
  const dupRes = await respondToPartnerRegister(
    new NextRequest("http://localhost:3001/v1/partner/auth/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
      },
      body: JSON.stringify({
        email: "founder@acme-academy.dev",
        password: "another-password-2026",
        organizationName: "Another Org",
      }),
    }),
    deps,
  );
  assert.equal(dupRes.status, 409);
  assert.equal((await dupRes.json()).code, "EMAIL_ALREADY_REGISTERED");

  // 2. While PENDING_APPROVAL: /me succeeds (showing PENDING_APPROVAL), but setup & attestations return 403 ISSUER_NOT_ACTIVE
  const mePending = await respondToPartnerMe(
    new NextRequest("http://localhost:3001/v1/partner/me", {
      headers: { origin: "http://localhost:3001", cookie: sessionCookie },
    }),
    deps,
  );
  assert.equal(mePending.status, 200);
  const mePendingBody = (await mePending.json()) as {
    status: string;
    setup: { isComplete: boolean };
  };
  assert.equal(mePendingBody.status, "PENDING_APPROVAL");
  assert.equal(mePendingBody.setup.isComplete, false);

  const listBlocked = await respondToPartnerAttestationList(
    new NextRequest("http://localhost:3001/v1/partner/attestations", {
      headers: { origin: "http://localhost:3001", cookie: sessionCookie },
    }),
    deps,
  );
  assert.equal(listBlocked.status, 403);
  assert.equal((await listBlocked.json()).code, "ISSUER_NOT_ACTIVE");

  const keyBlocked = await respondToPartnerUpdateSigningKey(
    new NextRequest("http://localhost:3001/v1/partner/setup/credentials", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
        cookie: sessionCookie,
      },
      body: JSON.stringify({
        signingPublicKey: "EbBrdQnMBhN8n7b9fG5zjQCqHUZDGmxkoZCmm5xv5N6e",
      }),
    }),
    deps,
  );
  assert.equal(keyBlocked.status, 403);

  // 3. Admin approves organization -> status becomes ACTIVE
  const org = await store.findOrganization("acme-academy");
  assert(org);
  store.seedOrganization({ ...org, status: "ACTIVE" });

  // Step 1a: Save signing key
  const keyOk = await respondToPartnerUpdateSigningKey(
    new NextRequest("http://localhost:3001/v1/partner/setup/credentials", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
        cookie: sessionCookie,
      },
      body: JSON.stringify({
        signingPublicKey: "EbBrdQnMBhN8n7b9fG5zjQCqHUZDGmxkoZCmm5xv5N6e",
      }),
    }),
    deps,
  );
  assert.equal(keyOk.status, 200);
  const keyOkBody = (await keyOk.json()) as {
    setup: { hasSigningKey: boolean; hasApiKey: boolean; hasPolicy: boolean; isComplete: boolean };
  };
  assert.equal(keyOkBody.setup.hasSigningKey, true);
  assert.equal(keyOkBody.setup.isComplete, false);

  // Step 1b: Rotate API key
  const apiKeyRes = await respondToPartnerRotateApiKey(
    new NextRequest("http://localhost:3001/v1/partner/setup/api-key", {
      method: "POST",
      headers: { origin: "http://localhost:3001", cookie: sessionCookie },
    }),
    deps,
  );
  assert.equal(apiKeyRes.status, 200);
  const apiKeyBody = (await apiKeyRes.json()) as { apiKey: string; apiKeyPrefix: string };
  assert(apiKeyBody.apiKey.startsWith("lki_live_"));
  assert.equal(apiKeyBody.apiKeyPrefix, apiKeyBody.apiKey.slice(0, 14));

  // Step 2: Bind Devnet policy & course
  const policyRes = await respondToPartnerUpdatePolicy(
    new NextRequest("http://localhost:3001/v1/partner/setup/policy", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
        cookie: sessionCookie,
      },
      body: JSON.stringify({
        cohortAddress: "ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1",
        courseId: "9e3e183e-c378-47c5-a189-24a546c2ebd1",
        policyVersion: "v2",
      }),
    }),
    deps,
  );
  assert.equal(policyRes.status, 200);
  const policyBody = (await policyRes.json()) as {
    cohortAddresses: string[];
    courseIds: string[];
    setup: { isComplete: boolean };
  };
  assert.deepEqual(policyBody.cohortAddresses, ["ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1"]);
  assert.deepEqual(policyBody.courseIds, ["9e3e183e-c378-47c5-a189-24a546c2ebd1"]);
  assert.equal(policyBody.setup.isComplete, true);
});

test("Per-issuer API key authorizes B2B attestation endpoints for its own active issuer only", async () => {
  const partnerKey = "lki_live_test_partner_key_1234567890abcdef";
  const partnerKeyHash = createHash("sha256").update(partnerKey, "utf8").digest("hex");
  const revokedKey = "lki_live_revoked_partner_key_1234567890ab";
  const revokedKeyHash = createHash("sha256").update(revokedKey, "utf8").digest("hex");

  const registry = new MemoryB2bIssuerRegistry([
    {
      issuerId: "acme-academy",
      label: "Acme Academy",
      publicKey: "EbBrdQnMBhN8n7b9fG5zjQCqHUZDGmxkoZCmm5xv5N6e",
      status: "ACTIVE",
      revokedAt: null,
      allowedClusters: ["devnet"],
      allowedCohortAddresses: ["ELci6joJnmSY5pfq6Nh1MYhJXMaUww179xRKaGkicGs1"],
      allowedCourseIds: ["9e3e183e-c378-47c5-a189-24a546c2ebd1"],
      allowedPolicyVersions: ["v2"],
      apiKeyHash: partnerKeyHash,
    },
    {
      issuerId: "revoked-org",
      label: "Revoked Org",
      publicKey: "EbBrdQnMBhN8n7b9fG5zjQCqHUZDGmxkoZCmm5xv5N6e",
      status: "REVOKED",
      revokedAt: "2027-01-10T00:00:00Z",
      allowedClusters: ["devnet"],
      allowedCohortAddresses: [],
      allowedCourseIds: [],
      allowedPolicyVersions: ["v2"],
      apiKeyHash: revokedKeyHash,
    },
  ]);

  assert.equal(
    verifyPerIssuerB2bApiKey(
      new Headers({ "x-lockin-internal-key": partnerKey }),
      registry.getIssuer("acme-academy"),
    ),
    true,
  );
  assert.equal(
    verifyPerIssuerB2bApiKey(
      new Headers({ "x-lockin-internal-key": "wrong-key" }),
      registry.getIssuer("acme-academy"),
    ),
    false,
  );
  assert.equal(
    verifyPerIssuerB2bApiKey(
      new Headers({ "x-lockin-internal-key": revokedKey }),
      registry.getIssuer("revoked-org"),
    ),
    false,
  );

  const attestationStore = new MemoryB2bAttestationStore();
  const verifierDeps: B2bVerifierDeps = {
    cluster: "devnet",
    issuerRegistry: registry,
    chainClient: DUMMY_CHAIN,
    store: attestationStore,
    executor: {
      verifierWallet: "",
      async executeDecision() {
        return { txStatus: "PENDING", txSignature: null };
      },
    },
    resolveApprovedCourseIdForCohort() {
      return "9e3e183e-c378-47c5-a189-24a546c2ebd1";
    },
  };

  // POST with valid per-issuer key passes auth (reaches payload validation -> 400 instead of 401)
  const postAuthed = await respondToB2bAttestation(
    new NextRequest("http://localhost:3000/v1/internal/b2b/attestations", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-lockin-internal-key": partnerKey,
      },
      body: JSON.stringify({ attestation: { issuerId: "acme-academy" } }),
    }),
    verifierDeps,
    { internalApiKey: "different-global-internal-key" },
  );
  assert.equal(postAuthed.status, 400);

  // POST with wrong key is rejected with 401
  const postWrongKey = await respondToB2bAttestation(
    new NextRequest("http://localhost:3000/v1/internal/b2b/attestations", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-lockin-internal-key": "lki_live_wrong_key",
      },
      body: JSON.stringify({ attestation: { issuerId: "acme-academy" } }),
    }),
    verifierDeps,
    { internalApiKey: "different-global-internal-key" },
  );
  assert.equal(postWrongKey.status, 401);

  // GET status with valid per-issuer key passes auth (reaches lookup -> 404 instead of 401)
  const statusAuthed = await respondToB2bAttestationStatus(
    new NextRequest(
      "http://localhost:3000/v1/internal/b2b/attestations/acme-academy/11111111-1111-4111-8111-111111111111",
      { headers: { "x-lockin-internal-key": partnerKey } },
    ),
    { issuerId: "acme-academy", decisionId: "11111111-1111-4111-8111-111111111111" },
    attestationStore,
    { internalApiKey: "different-global-internal-key", issuerRegistry: registry },
  );
  assert.equal(statusAuthed.status, 404);

  // GET status for another issuer using acme-academy's key -> 401
  const statusCrossIssuer = await respondToB2bAttestationStatus(
    new NextRequest(
      "http://localhost:3000/v1/internal/b2b/attestations/revoked-org/11111111-1111-4111-8111-111111111111",
      { headers: { "x-lockin-internal-key": partnerKey } },
    ),
    { issuerId: "revoked-org", decisionId: "11111111-1111-4111-8111-111111111111" },
    attestationStore,
    { internalApiKey: "different-global-internal-key", issuerRegistry: registry },
  );
  assert.equal(statusCrossIssuer.status, 401);
});

test("Devnet Send PASS signs a queued result only for the configured partner and demo wallet", async () => {
  const { store, deps: partner } = createHarness();
  const { cohort, config: courseConfig } = createTestCohortAndConfig();
  cohort.openCourse = { bonus: BigInt(2_000_000), canReserveBonus: true };
  const wallet = createTestWallet().address;
  const commitment = createActiveCommitment(cohort, wallet);
  const chain = new FakeChainClient(cohort, commitment.lockedAt + 10);
  chain.commitments.set(wallet, commitment);
  const email = "rehearsal@example.test";
  const origin = partner.protocolOrigin;
  const register = await respondToPartnerRegister(new NextRequest(`${origin}/v1/partner/auth/register`, {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "synthetic-password", organizationName: "Devnet Rehearsal" }),
  }), partner);
  assert.equal(register.status, 201);
  const { issuerId } = await register.json();
  const cookie = register.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert.ok(cookie);
  const org = await store.findOrganization(issuerId);
  assert.ok(org);

  const signingSeed = Buffer.alloc(32, 7);
  const signingPublicKey = deriveEd25519PublicKeyBase58(signingSeed);
  store.seedOrganization({
    ...org, status: "ACTIVE", signingPublicKey, hasApiKey: true,
    allowedCohortAddresses: [cohort.cohortAddress], allowedCourseIds: [courseConfig.course.courseId],
    allowedPolicyVersions: ["v1"],
  });
  const verifier: B2bVerifierDeps = {
    cluster: "devnet", chainClient: chain,
    issuerRegistry: new MemoryB2bIssuerRegistry([{
      issuerId, label: "Devnet Rehearsal", status: "ACTIVE", publicKey: signingPublicKey, revokedAt: null,
      allowedClusters: ["devnet"], allowedCourseIds: [courseConfig.course.courseId],
      allowedCohortAddresses: [cohort.cohortAddress], allowedPolicyVersions: ["v1"],
    }]),
    store: new MemoryB2bAttestationStore(),
    executor: {
      verifierWallet: cohort.verifier,
      async executeDecision() { return { txStatus: "PENDING", txSignature: null }; },
    },
    resolveApprovedCourseIdForCohort: () => courseConfig.course.courseId,
    now: () => new Date(chain.nowUnix * 1000),
  };
  const config = { issuerId, email, policy: cohort.cohortAddress, wallets: [wallet], signingSeed };
  const deps = { partner, verifier, config, verifyDevnet: async () => true };
  function request(wallet?: string, requestOrigin = origin) {
    return new NextRequest(`${origin}/v1/partner/demo-pass`, {
      method: wallet ? "POST" : "GET",
      headers: { origin: requestOrigin, cookie, "Content-Type": "application/json" },
      body: wallet ? JSON.stringify({ wallet }) : undefined,
    });
  }

  const options = await respondToPartnerDemoPass(request(), deps);
  assert.equal(options.status, 200);
  assert.deepEqual(await options.json(), { wallets: [wallet] });
  assert.equal((await respondToPartnerDemoPass(request(wallet, "https://wrong.example"), deps)).status, 400);
  assert.equal((await respondToPartnerDemoPass(request(createTestWallet().address), deps)).status, 400);
  assert.equal((await respondToPartnerDemoPass(request(wallet), {
    ...deps, config: { ...config, email: "another@example.test" },
  })).status, 404);
  assert.equal((await respondToPartnerDemoPass(request(wallet), {
    ...deps, verifyDevnet: async () => false,
  })).status, 404);

  const accepted = await respondToPartnerDemoPass(request(wallet), deps);
  assert.equal(accepted.status, 201, JSON.stringify(await accepted.clone().json()));
  const result = await accepted.json();
  assert.equal(result.txStatus, "PENDING");
  assert.equal(result.commitmentAddress, commitment.address);
  assert.equal((await respondToPartnerDemoPass(request(wallet), deps)).status, 409);
});
