import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST as issueCredentialRoute } from "../app/v1/me/credentials/route";
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import { MemoryAuthStore } from "../lib/server/auth";
import {
  CREDENTIAL_LEVEL,
  CREDENTIAL_MAX_TX_BYTES,
  CREDENTIAL_SCHEMA_VERSION,
  type CredentialChainClient,
  type CredentialServiceDependencies,
  MemoryCredentialStore,
  type OnChainCredentialVerification,
  buildCompletionCredentialTransaction,
  buildCredentialMetadataSpec,
  deriveCredentialMintKeypair,
  deriveCredentialRecipientAta,
  respondToGetProofCredential,
  respondToIssueMyCredential,
} from "../lib/server/credential-service";
import { hashSessionToken } from "../lib/server/crypto";
import type { PassProofChainReader } from "../lib/server/pass-proof";
import type { OnChainCommitment } from "../lib/server/solana";
import {
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

interface MockIssuedOnChainRecord {
  mintAddress: string;
  recipientAta: string;
  recipientWallet: string;
  commitmentAddress: string;
  policyAddress: string;
  courseId: string;
  passedAt: string;
  issuerAddress: string;
  txSignature: string;
  issuedAt: string;
}

async function createCredentialTestHarness(options?: {
  now?: Date;
  issuerKeypair?: Keypair | null;
}) {
  const { cohort, config } = createTestCohortAndConfig();
  const issuer = options?.issuerKeypair === undefined ? Keypair.generate() : options.issuerKeypair;
  const learner = createTestWallet();
  const otherLearner = createTestWallet();

  const effectiveConfig = {
    ...config,
    credentialIssuerAddress: issuer ? issuer.publicKey.toBase58() : "",
    credentialApprovedIssuers: issuer ? [issuer.publicKey.toBase58()] : [],
  };

  const authStore = new MemoryAuthStore();
  const learnerToken = `cred-session-${randomUUID()}`;
  const otherToken = `cred-other-${randomUUID()}`;
  const expiresAt = new Date("2100-01-01T00:00:00Z");

  await authStore.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(learnerToken, effectiveConfig.sessionSecret),
    wallet: learner.address,
    expiresAt,
  });
  await authStore.insertSession({
    id: randomUUID(),
    tokenHash: hashSessionToken(otherToken, effectiveConfig.sessionSecret),
    wallet: otherLearner.address,
    expiresAt,
  });

  const active = createActiveCommitment(cohort, learner.address);
  const settledPass: OnChainCommitment = {
    ...active,
    state: "SETTLED",
    outcome: "PASS",
    finalizedAt: active.lockedAt + 3600,
    settledAt: active.lockedAt + 3660,
  };

  const commitments = new Map<string, OnChainCommitment>([[settledPass.address, settledPass]]);
  const issuedOnChain = new Map<string, MockIssuedOnChainRecord>();
  const store = new MemoryCredentialStore();

  let currentNow = options?.now ?? new Date("2027-01-17T10:05:00Z");
  let failPassProofRpc = false;
  let failMintRpc = false;
  let crashAfterMintSend = false;
  let issueCallCount = 0;

  const passProofChainReader: PassProofChainReader = {
    async getCommitmentByAddress(commitmentAddress: string) {
      if (failPassProofRpc) throw new Error("Simulated Devnet RPC outage");
      return commitments.get(commitmentAddress) ?? null;
    },
    async getPolicyMeta(policyAddress: string) {
      if (failPassProofRpc) throw new Error("Simulated Devnet RPC outage");
      if (policyAddress !== cohort.cohortAddress) return null;
      return { cohortId: cohort.cohortId, rubricVersion: cohort.rubricVersion };
    },
  };

  const credentialChainClient: CredentialChainClient = {
    async verifyCredentialOnChain({ mintAddress, expected, approvedIssuers }) {
      if (failPassProofRpc) throw new Error("Simulated Devnet RPC outage");
      const record = issuedOnChain.get(mintAddress);
      if (!record) return { verified: false, reason: "MINT_NOT_FOUND" };
      if (!approvedIssuers.includes(record.issuerAddress)) {
        return { verified: false, reason: "ISSUER_SIGNER_NOT_VERIFIED" };
      }
      if (
        record.commitmentAddress !== expected.commitmentAddress ||
        record.policyAddress !== expected.policyAddress ||
        record.courseId !== expected.courseId ||
        record.recipientWallet !== expected.recipientWallet ||
        record.passedAt !== expected.passedAt
      ) {
        return { verified: false, reason: "METADATA_MISMATCH" };
      }
      const verified: OnChainCredentialVerification = {
        verified: true,
        mintAddress: record.mintAddress,
        recipientAta: record.recipientAta,
        issuerAddress: record.issuerAddress,
        txSignature: record.txSignature,
        issuedAt: record.issuedAt,
        nonTransferableVerified: true,
      };
      return verified;
    },
    async issueCredentialOnChain({ issuer: signer, mintKeypair, proof }) {
      issueCallCount += 1;
      if (failMintRpc) {
        throw new Error("Simulated Devnet sendRawTransaction failure");
      }
      const mintAddress = mintKeypair.publicKey.toBase58();
      const recipientAta = deriveCredentialRecipientAta(mintAddress, proof.learnerWallet).toBase58();
      const txSignature = `5SbtMintTx${randomUUID().replaceAll("-", "")}111111111111111111111111`;
      const issuedAt = currentNow.toISOString().replace(/\.\d{3}Z$/, "Z");
      issuedOnChain.set(mintAddress, {
        mintAddress,
        recipientAta,
        recipientWallet: proof.learnerWallet,
        commitmentAddress: proof.commitmentAddress,
        policyAddress: proof.policyAddress,
        courseId: proof.courseId,
        passedAt: proof.finalizedAt,
        issuerAddress: signer.publicKey.toBase58(),
        txSignature,
        issuedAt,
      });
      if (crashAfterMintSend) {
        throw new Error("Simulated post-send confirmation timeout");
      }
      return { txSignature, issuedAt, recipientAta };
    },
  };

  let forbiddenIssuers: string[] = [
    cohort.operator,
    cohort.verifier,
    cohort.appealReviewer,
    cohort.slashDestination,
  ];

  const dependencies: CredentialServiceDependencies = {
    config: effectiveConfig,
    now: () => currentNow,
    getAuthStore: () => authStore,
    getPassProofChainReader: () => passProofChainReader,
    getPassProofDecisionReader: () => null,
    getCredentialStore: () => store,
    getCredentialChainClient: () => credentialChainClient,
    loadIssuerKeypair: async () => issuer,
    getForbiddenIssuerAddresses: async () => forbiddenIssuers,
  };

  return {
    cohort,
    config: effectiveConfig,
    issuer,
    learner,
    otherLearner,
    learnerCookie: `lockin_session=${learnerToken}`,
    otherCookie: `lockin_session=${otherToken}`,
    active,
    settledPass,
    commitments,
    issuedOnChain,
    store,
    dependencies,
    getIssueCallCount: () => issueCallCount,
    setNow: (next: Date) => {
      currentNow = next;
    },
    setFailPassProofRpc: (value: boolean) => {
      failPassProofRpc = value;
    },
    setFailMintRpc: (value: boolean) => {
      failMintRpc = value;
    },
    setCrashAfterMintSend: (value: boolean) => {
      crashAfterMintSend = value;
    },
    setForbiddenIssuers: (next: string[]) => {
      forbiddenIssuers = next;
    },
  };
}

test("B3-02 atomic Token-2022 NonTransferable tx fits Solana packet limit and keeps metadata minimal", () => {
  const issuer = Keypair.generate();
  const recipient = Keypair.generate().publicKey;
  const commitmentAddress = Keypair.generate().publicKey.toBase58();
  const policyAddress = Keypair.generate().publicKey.toBase58();

  const mintA = deriveCredentialMintKeypair(issuer.secretKey, commitmentAddress);
  const mintB = deriveCredentialMintKeypair(issuer.secretKey, commitmentAddress);
  assert.equal(mintA.publicKey.toBase58(), mintB.publicKey.toBase58());

  const otherMint = deriveCredentialMintKeypair(
    issuer.secretKey,
    Keypair.generate().publicKey.toBase58(),
  );
  assert.notEqual(mintA.publicKey.toBase58(), otherMint.publicKey.toBase58());

  const spec = buildCredentialMetadataSpec(
    {
      commitmentAddress,
      policyAddress,
      courseId: "9e3e183e-c378-47c5-a189-24a546c2ebd1",
      courseTitle: "Solana Foundations",
      finalizedAt: "2026-12-09T05:20:52Z",
    },
    "https://lock-in.dev",
  );

  const fieldMap = new Map(spec.additionalMetadata);
  assert.equal(fieldMap.get("schema"), CREDENTIAL_SCHEMA_VERSION);
  assert.equal(fieldMap.get("commitment"), commitmentAddress);
  assert.equal(fieldMap.get("policy"), policyAddress);
  assert.equal(fieldMap.get("level"), CREDENTIAL_LEVEL);
  assert.equal(fieldMap.size, 6);

  const { transaction } = buildCompletionCredentialTransaction({
    issuer: issuer.publicKey,
    mint: mintA.publicKey,
    recipientWallet: recipient,
    spec,
    mintRentLamports: 5_000_000,
    recentBlockhash: "11111111111111111111111111111111",
  });
  transaction.sign(issuer, mintA);
  const serialized = transaction.serialize();
  assert.ok(
    serialized.length <= CREDENTIAL_MAX_TX_BYTES,
    `Signed tx length ${serialized.length} exceeded ${CREDENTIAL_MAX_TX_BYTES}`,
  );

  // Confirm Token-2022 program is invoked and no private fields leak into metadata.
  assert.ok(
    transaction.instructions.some((ix) => ix.programId.equals(TOKEN_2022_PROGRAM_ID)),
    "Expected Token-2022 program instructions",
  );
  const serializedSpec = JSON.stringify(spec);
  for (const forbidden of ["score", "quiz", "artifactUrl", "reviewer", "correctOptionId"]) {
    assert.equal(serializedSpec.includes(forbidden), false);
  }
});

test("B3-02 valid PASS mints once (201), replays idempotently (200), and exposes public verified status", async () => {
  const harness = await createCredentialTestHarness();

  // Before minting, public GET returns NOT_ISSUED.
  const beforeRes = await respondToGetProofCredential(
    harness.settledPass.address,
    harness.dependencies,
  );
  assert.equal(beforeRes.status, 200);
  assert.equal(beforeRes.headers.get("cache-control"), "no-store");
  const beforeBody = await beforeRes.json();
  assertMatchesOpenApiSchema("ProofCredentialStatusResponse", beforeBody);
  assert.equal(beforeBody.status, "NOT_ISSUED");

  // First opt-in POST issues credential (201 Created).
  const firstRes = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: harness.settledPass.address },
    harness.dependencies,
  );
  assert.equal(firstRes.status, 201);
  assert.equal(firstRes.headers.get("cache-control"), "no-store");
  const firstBody = await firstRes.json();
  assertMatchesOpenApiSchema("IssueCredentialResponse", firstBody);
  assert.equal(firstBody.alreadyIssued, false);
  assert.equal(firstBody.credential.commitmentAddress, harness.settledPass.address);
  assert.equal(firstBody.credential.recipientWallet, harness.learner.address);
  assert.equal(firstBody.credential.level, "PASS");
  assert.equal(firstBody.credential.nonTransferableVerified, true);
  assert.equal(harness.getIssueCallCount(), 1);

  // Repeated opt-in POST returns 200 OK idempotently with zero duplicate mints.
  const replayRes = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: harness.settledPass.address },
    harness.dependencies,
  );
  assert.equal(replayRes.status, 200);
  assert.equal(replayRes.headers.get("cache-control"), "no-store");
  const replayBody = await replayRes.json();
  assertMatchesOpenApiSchema("IssueCredentialResponse", replayBody);
  assert.equal(replayBody.alreadyIssued, true);
  assert.deepEqual(replayBody.credential, firstBody.credential);
  assert.equal(harness.getIssueCallCount(), 1);

  // Public GET now returns ISSUED with exact verified credential.
  const afterRes = await respondToGetProofCredential(
    harness.settledPass.address,
    harness.dependencies,
  );
  assert.equal(afterRes.status, 200);
  const afterBody = await afterRes.json();
  assertMatchesOpenApiSchema("ProofCredentialStatusResponse", afterBody);
  assert.equal(afterBody.status, "ISSUED");
  assert.deepEqual(afterBody.credential, firstBody.credential);
});

test("B3-02 rejects unauthenticated, wrong wallet, non-PASS, invalid/unknown IDs, and issuer role collision", async () => {
  const harness = await createCredentialTestHarness();

  // 401 unauthenticated.
  const unauthRes = await respondToIssueMyCredential(
    null,
    { commitmentAddress: harness.settledPass.address },
    harness.dependencies,
  );
  assert.equal(unauthRes.status, 401);
  assertMatchesOpenApiSchema("Error", await unauthRes.json());

  // 400 malformed commitment address.
  const badRes = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: "not-a-pubkey" },
    harness.dependencies,
  );
  assert.equal(badRes.status, 400);
  assertMatchesOpenApiSchema("Error", await badRes.json());

  // 403 another wallet attempting to mint learner's PASS.
  const otherWalletRes = await respondToIssueMyCredential(
    harness.otherCookie,
    { commitmentAddress: harness.settledPass.address },
    harness.dependencies,
  );
  assert.equal(otherWalletRes.status, 403);
  const otherBody = await otherWalletRes.json();
  assertMatchesOpenApiSchema("Error", otherBody);
  assert.equal(otherBody.code, "CREDENTIAL_FORBIDDEN");

  // 403 non-PASS states (ACTIVE, PROVISIONAL_FAIL, SETTLED FAIL, FINAL CANCELLED).
  for (const nonPass of [
    harness.active,
    { ...harness.active, state: "PROVISIONAL_FAIL" as const },
    { ...harness.active, state: "SETTLED" as const, outcome: "FAIL" as const },
    { ...harness.active, state: "FINAL" as const, outcome: "CANCELLED" as const },
  ]) {
    harness.commitments.set(harness.settledPass.address, nonPass);
    const res = await respondToIssueMyCredential(
      harness.learnerCookie,
      { commitmentAddress: harness.settledPass.address },
      harness.dependencies,
    );
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, "CREDENTIAL_FORBIDDEN");

    const getRes = await respondToGetProofCredential(
      harness.settledPass.address,
      harness.dependencies,
    );
    assert.equal(getRes.status, 404);
  }

  // Restore PASS and check 404 unknown commitment.
  harness.commitments.set(harness.settledPass.address, harness.settledPass);
  const unknownAddress = Keypair.generate().publicKey.toBase58();
  const notFoundRes = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: unknownAddress },
    harness.dependencies,
  );
  assert.equal(notFoundRes.status, 404);
  assert.equal((await notFoundRes.json()).code, "COMMITMENT_NOT_FOUND");

  // Role separation: if issuer matches a cohort role, refuse issuance with 503.
  assert.ok(harness.issuer);
  harness.setForbiddenIssuers([harness.issuer.publicKey.toBase58()]);
  const collisionRes = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: harness.settledPass.address },
    harness.dependencies,
  );
  assert.equal(collisionRes.status, 503);
  assert.equal(harness.getIssueCallCount(), 0);
});

test("B3-02 crash recovery reconciles on-chain mint, blocks fresh PENDING races (409), and never downgrades CONFIRMED", async () => {
  const harness = await createCredentialTestHarness();
  assert.ok(harness.issuer);

  // 1. Fresh PENDING lease returns 409 CREDENTIAL_ISSUANCE_IN_PROGRESS.
  const mintKeypair = deriveCredentialMintKeypair(
    harness.issuer.secretKey,
    harness.settledPass.address,
  );
  const mintAddress = mintKeypair.publicKey.toBase58();
  const recipientAta = deriveCredentialRecipientAta(mintAddress, harness.learner.address).toBase58();

  const initialLeaseId = randomUUID();
  await harness.store.claimIssuanceLease({
    commitmentAddress: harness.settledPass.address,
    recipientWallet: harness.learner.address,
    policyAddress: harness.cohort.cohortAddress,
    courseId: harness.config.course.courseId,
    issuerPubkey: harness.issuer.publicKey.toBase58(),
    mintAddress,
    recipientAta,
    leaseId: initialLeaseId,
    now: new Date("2027-01-17T10:05:00Z"),
    staleBefore: new Date("2027-01-17T10:04:00Z"),
  });

  const inProgressRes = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: harness.settledPass.address },
    harness.dependencies,
  );
  assert.equal(inProgressRes.status, 409);
  assert.equal((await inProgressRes.json()).code, "CREDENTIAL_ISSUANCE_IN_PROGRESS");

  // 2. Simulate post-send crash: mint already exists on-chain, lease becomes stale -> retry reconciles to CONFIRMED with zero new tx!
  const onChainTx = `5AlreadyMintedOnChainTx${randomUUID().replaceAll("-", "")}11111111111`;
  harness.issuedOnChain.set(mintAddress, {
    mintAddress,
    recipientAta,
    recipientWallet: harness.learner.address,
    commitmentAddress: harness.settledPass.address,
    policyAddress: harness.cohort.cohortAddress,
    courseId: harness.config.course.courseId,
    passedAt: new Date((harness.settledPass.finalizedAt ?? 0) * 1000)
      .toISOString()
      .replace(/\.\d{3}Z$/, "Z"),
    issuerAddress: harness.issuer.publicKey.toBase58(),
    txSignature: onChainTx,
    issuedAt: "2027-01-17T10:05:05Z",
  });

  // Advance clock past 60s lease TTL.
  harness.setNow(new Date("2027-01-17T10:07:00Z"));
  const recoveredRes = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: harness.settledPass.address },
    harness.dependencies,
  );
  assert.equal(recoveredRes.status, 200);
  const recoveredBody = await recoveredRes.json();
  assert.equal(recoveredBody.alreadyIssued, true);
  assert.equal(recoveredBody.credential.txSignature, onChainTx);
  assert.equal(harness.getIssueCallCount(), 0);

  // 3. Stale worker calling markFailed cannot downgrade CONFIRMED.
  const downgraded = await harness.store.markFailed({
    commitmentAddress: harness.settledPass.address,
    leaseId: initialLeaseId,
    errorMessage: "Late error from crashed worker",
    now: new Date("2027-01-17T10:08:00Z"),
  });
  assert.equal(downgraded, false);
  const finalRow = await harness.store.findByCommitment(harness.settledPass.address);
  assert.equal(finalRow?.status, "CONFIRMED");
});

test("B3-02 forged mint signed by unapproved issuer is rejected by verification", async () => {
  const harness = await createCredentialTestHarness();
  assert.ok(harness.issuer);

  const mintKeypair = deriveCredentialMintKeypair(
    harness.issuer.secretKey,
    harness.settledPass.address,
  );
  const mintAddress = mintKeypair.publicKey.toBase58();
  const recipientAta = deriveCredentialRecipientAta(mintAddress, harness.learner.address).toBase58();

  // Attacker mints with an unapproved signer address.
  const attackerAddress = new PublicKey(Keypair.generate().publicKey).toBase58();
  harness.issuedOnChain.set(mintAddress, {
    mintAddress,
    recipientAta,
    recipientWallet: harness.learner.address,
    commitmentAddress: harness.settledPass.address,
    policyAddress: harness.cohort.cohortAddress,
    courseId: harness.config.course.courseId,
    passedAt: new Date((harness.settledPass.finalizedAt ?? 0) * 1000)
      .toISOString()
      .replace(/\.\d{3}Z$/, "Z"),
    issuerAddress: attackerAddress,
    txSignature: `5ForgedMintTx${randomUUID().replaceAll("-", "")}11111111111111111111`,
    issuedAt: "2027-01-17T10:05:05Z",
  });

  const publicRes = await respondToGetProofCredential(
    harness.settledPass.address,
    harness.dependencies,
  );
  assert.equal(publicRes.status, 200);
  const body = await publicRes.json();
  assert.equal(body.status, "NOT_ISSUED");
});


test("credential issuance rejects cross-origin requests before processing the body", async () => {
  const response = await issueCredentialRoute(new NextRequest("http://localhost/v1/me/credentials", {
    method: "POST",
    headers: { Origin: "https://example.test", "Sec-Fetch-Site": "cross-site" },
  }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).message, "Request origin is not allowed.");
});

test("credential issuance enforces a per-wallet request limit before reading the chain", async () => {
  const harness = await createCredentialTestHarness();
  const response = await respondToIssueMyCredential(
    harness.learnerCookie,
    { commitmentAddress: harness.settledPass.address },
    {
      ...harness.dependencies,
      getRateLimitStore: () => ({
        async hit(bucket, limit, seconds) {
          assert.equal(bucket, `credential:issue:${harness.learner.address}`);
          assert.equal(limit, 10);
          assert.equal(seconds, 60);
          return false;
        },
      }),
      getPassProofChainReader: () => assert.fail("rate-limited requests must not reach the chain"),
    },
  );
  assert.equal(response.status, 429);
  assert.equal((await response.json()).code, "RATE_LIMITED");
  assert.equal(harness.getIssueCallCount(), 0);
});
