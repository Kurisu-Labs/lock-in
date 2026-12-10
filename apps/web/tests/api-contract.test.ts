import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  buildSettleCommitmentTransaction,
} from "../lib/client/escrow";
import {
  MemoryAuthStore,
  clearWalletSession,
  createWalletSessionFromChallenge,
  issueWalletChallenge,
  resolveWalletSession,
} from "../lib/server/auth";
import { getMyCommitmentProjection } from "../lib/server/commitment-service";
import { getPublishedCourse } from "../lib/server/course-service";
import { MemoryRateLimitStore, verifyBrowserOrigin } from "../lib/server/http";
import {
  RetryExhaustedError,
  evaluateDueReminders,
  executeWithRetry,
  reconcileCohortCommitments,
  shouldAttemptJobNow,
} from "../lib/server/ops-core";
import {
  MemorySubmissionStore,
  recordLearnerSubmission,
} from "../lib/server/submission-service";
import {
  FakeChainClient,
  MemoryPrivateLearningReader,
  assertMatchesOpenApiSchema,
  createActiveCommitment,
  createTestCohortAndConfig,
  createTestWallet,
} from "./helpers";

test("Auth: single-use challenge, Ed25519 verification, origin binding, logout, and rate limit", async () => {
  const store = new MemoryAuthStore();
  const wallet = createTestWallet();
  const otherWallet = createTestWallet();
  const now = new Date("2027-01-01T12:00:00Z");

  // 1. Reject invalid wallet & extra fields
  const badWallet = await issueWalletChallenge(store, { wallet: "not-a-pubkey" }, {
    origin: "http://localhost:3000",
    cluster: "devnet",
    ttlSeconds: 300,
    now,
  });
  assert.equal(badWallet.ok, false);
  if (!badWallet.ok) {
    assert.equal(badWallet.status, 400);
    assertMatchesOpenApiSchema("Error", { code: badWallet.code, message: badWallet.message });
  }

  // 2. Issue valid challenge
  const issued = await issueWalletChallenge(store, { wallet: wallet.address }, {
    origin: "http://localhost:3000",
    cluster: "devnet",
    ttlSeconds: 300,
    now,
  });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;
  assert.equal(issued.status, 201);
  assertMatchesOpenApiSchema("WalletChallenge", issued.data);

  // 3. Reject wrong origin on verification (and consumes challenge so replay fails)
  const validSig = wallet.signMessageBase64(issued.data.message);
  const wrongOrigin = await createWalletSessionFromChallenge(
    store,
    { challengeId: issued.data.challengeId, signature: validSig },
    {
      origin: "https://evil.example",
      cluster: "devnet",
      sessionSecret: "secret",
      sessionTtlSeconds: 3600,
      now,
    },
  );
  assert.equal(wrongOrigin.ok, false);
  if (!wrongOrigin.ok) {
    assert.equal(wrongOrigin.status, 401);
    assert.equal(wrongOrigin.code, "CHALLENGE_INVALID");
  }

  // 4. Reusing consumed challenge fails even with right origin
  const replayConsume = await createWalletSessionFromChallenge(
    store,
    { challengeId: issued.data.challengeId, signature: validSig },
    {
      origin: "http://localhost:3000",
      cluster: "devnet",
      sessionSecret: "secret",
      sessionTtlSeconds: 3600,
      now,
    },
  );
  assert.equal(replayConsume.ok, false);

  // 5. Reject wrong signer
  const issued2 = await issueWalletChallenge(store, { wallet: wallet.address }, {
    origin: "http://localhost:3000",
    cluster: "devnet",
    ttlSeconds: 300,
    now,
  });
  assert(issued2.ok);
  const wrongSig = otherWallet.signMessageBase64(issued2.data.message);
  const badSigRes = await createWalletSessionFromChallenge(
    store,
    { challengeId: issued2.data.challengeId, signature: wrongSig },
    {
      origin: "http://localhost:3000",
      cluster: "devnet",
      sessionSecret: "secret",
      sessionTtlSeconds: 3600,
      now,
    },
  );
  assert.equal(badSigRes.ok, false);
  if (!badSigRes.ok) assert.equal(badSigRes.status, 401);

  // 6. Reject expired challenge
  const issued3 = await issueWalletChallenge(store, { wallet: wallet.address }, {
    origin: "http://localhost:3000",
    cluster: "devnet",
    ttlSeconds: 300,
    now,
  });
  assert(issued3.ok);
  const expiredRes = await createWalletSessionFromChallenge(
    store,
    {
      challengeId: issued3.data.challengeId,
      signature: wallet.signMessageBase64(issued3.data.message),
    },
    {
      origin: "http://localhost:3000",
      cluster: "devnet",
      sessionSecret: "secret",
      sessionTtlSeconds: 3600,
      now: new Date(now.getTime() + 301_000),
    },
  );
  assert.equal(expiredRes.ok, false);

  // 7. Succeed with valid Ed25519 signature, resolve cookie, and revoke via logout
  const issued4 = await issueWalletChallenge(store, { wallet: wallet.address }, {
    origin: "https://lockin.example",
    cluster: "devnet",
    ttlSeconds: 300,
    now,
  });
  assert(issued4.ok);
  const sessionRes = await createWalletSessionFromChallenge(
    store,
    {
      challengeId: issued4.data.challengeId,
      signature: wallet.signMessageBase64(issued4.data.message),
    },
    {
      origin: "https://lockin.example",
      cluster: "devnet",
      sessionSecret: "secret",
      sessionTtlSeconds: 3600,
      now,
    },
  );
  assert.equal(sessionRes.ok, true);
  if (!sessionRes.ok) return;
  assert.equal(sessionRes.status, 200);
  assert.equal(sessionRes.data.wallet, wallet.address);
  const cookie = sessionRes.headers?.["Set-Cookie"] ?? "";
  assert(cookie.includes("HttpOnly"));
  assert(cookie.includes("SameSite=Lax"));
  assert(cookie.includes("Secure"));

  const resolved = await resolveWalletSession(store, cookie, "secret", now);
  assert.equal(resolved, wallet.address);

  const logout = await clearWalletSession(store, cookie, {
    origin: "https://lockin.example",
    sessionSecret: "secret",
    now,
  });
  assert.equal(logout.status, 204);
  assert(logout.headers["Set-Cookie"].includes("Max-Age=0"));
  assert.equal(await resolveWalletSession(store, cookie, "secret", now), null);

  // 8. Origin guard & rate limiter
  const crossSite = new Headers({ origin: "https://attacker.test", "sec-fetch-site": "cross-site" });
  assert.equal(verifyBrowserOrigin(crossSite, "http://localhost:3000").ok, false);
  const sameSite = new Headers({ origin: "http://127.0.0.1:3000", "sec-fetch-site": "same-origin" });
  assert.equal(verifyBrowserOrigin(sameSite, "http://localhost:3000").ok, true);

  const limiter = new MemoryRateLimitStore();
  assert.equal(await limiter.hit("k", 2, 60, now), true);
  assert.equal(await limiter.hit("k", 2, 60, now), true);
  assert.equal(await limiter.hit("k", 2, 60, now), false);
});

test("Course & Commitment: OpenAPI schema compliance, null vs 503 distinction, and FinalFunds mapping", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const chain = new FakeChainClient(cohort, cohort.enrollmentOpensAt + 60);
  const learning = new MemoryPrivateLearningReader();

  // 1. GET /v1/course matches OpenAPI including slashDestination & windows
  const courseRes = await getPublishedCourse(chain, config);
  assert.equal(courseRes.ok, true);
  if (!courseRes.ok) return;
  assertMatchesOpenApiSchema("Course", courseRes.data);
  assert.deepEqual(courseRes.data.assessment, {
    requiresArtifact: true,
    passingScore: 3,
    totalQuestions: 3,
  });
  assert.equal(courseRes.data.cohort.slashDestination, cohort.slashDestination);
  assert.equal(courseRes.data.cohort.openingPreview.failSlash, "10000000");

  // 2. Eligible wallet without commitment returns commitment: null, canEnroll: true
  chain.permits.add(wallet.address);
  const eligible = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(eligible.ok, true);
  if (!eligible.ok) return;
  assertMatchesOpenApiSchema("MyCommitment", eligible.data);
  assert.equal(eligible.data.canEnroll, true);
  assert.equal(eligible.data.commitment, null);

  // 3. RPC outage MUST return 503 (never commitment: null!)
  chain.failRpc = true;
  const outage = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert.equal(outage.ok, false);
  if (!outage.ok) {
    assert.equal(outage.status, 503);
    assert.equal(outage.code, "TEMPORARILY_UNAVAILABLE");
    assertMatchesOpenApiSchema("Error", { code: outage.code, message: outage.message });
  }
  chain.failRpc = false;

  // 4. Active, ProvisionalFail, FinalPass, and SettledFail all satisfy OpenAPI allOf rules
  const active = createActiveCommitment(cohort, wallet.address);
  chain.commitments.set(wallet.address, active);
  const activeProj = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert(activeProj.ok);
  assertMatchesOpenApiSchema("MyCommitment", activeProj.data);
  assert.equal(activeProj.data.commitment?.finalizedAt, null);
  assert.equal(activeProj.data.commitment?.settledAt, null);

  chain.commitments.set(wallet.address, {
    ...active,
    state: "PROVISIONAL_FAIL",
    appealClosesAt: active.cutoffAt + cohort.appealSeconds,
  });
  learning.reasons.set(active.address, "Missing Devnet account lookup proof.");
  const failProj = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert(failProj.ok);
  assertMatchesOpenApiSchema("MyCommitment", failProj.data);
  assert.equal(failProj.data.commitment?.reason, "Missing Devnet account lookup proof.");

  chain.commitments.set(wallet.address, {
    ...active,
    state: "SETTLED",
    outcome: "FAIL",
    funds: { refund: BigInt("10000000"), slash: BigInt("10000000") },
    appealClosesAt: active.cutoffAt + cohort.appealSeconds,
    finalizedAt: active.cutoffAt + cohort.appealSeconds,
    settledAt: active.cutoffAt + cohort.appealSeconds + 300,
  });
  const settledProj = await getMyCommitmentProjection(chain, learning, wallet.address, config);
  assert(settledProj.ok);
  assertMatchesOpenApiSchema("MyCommitment", settledProj.data);
  assert.deepEqual(settledProj.data.commitment?.funds, {
    principal: "20000000",
    refund: "10000000",
    slash: "10000000",
  });
});

test("Submissions: idempotent replay pre/post cutoff, conflict, retake gating, withdrawal cutoff, and atomic race", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);
  const chain = new FakeChainClient(cohort, active.lockedAt + 60);
  chain.commitments.set(wallet.address, active);
  const store = new MemorySubmissionStore();

  const key1 = randomUUID();
  const payload1 = {
    answers: [
      { questionId: "token-balance-check", optionId: "token-balances" },
      { questionId: "account-owner", optionId: "program-id" },
    ],
    artifactUrl: "https://github.com/example/solana-lookup",
  };

  // 1. Atomic concurrency race: 5 simultaneous requests with distinct keys -> only 1 creates attempt 1
  const raceResults = await Promise.all(
    [key1, randomUUID(), randomUUID(), randomUUID(), randomUUID()].map((key) =>
      recordLearnerSubmission(chain, store, {
        wallet: wallet.address,
        idempotencyKey: key,
        body: payload1,
        config,
        now: new Date((active.cutoffAt - 100) * 1000),
      }),
    ),
  );
  const created = raceResults.filter((res) => res.ok && res.status === 201);
  const rejectedRetake = raceResults.filter(
    (res) => !res.ok && res.status === 409 && res.code === "RETAKE_NOT_AVAILABLE",
  );
  assert.equal(created.length, 1);
  assert.equal(rejectedRetake.length, 4);
  if (!created[0]?.ok) return;
  assertMatchesOpenApiSchema("SubmissionReceipt", created[0].data);
  assert.equal(created[0].data.attempt, 1);

  const winningKey = store.rows[0].idempotencyKey;

  // 2. Replay with equivalent body (different answer ordering!) AFTER cutoff has closed -> 200 original receipt
  const replayAfterCutoff = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: winningKey,
    body: {
      answers: [
        { questionId: "account-owner", optionId: "program-id" },
        { questionId: "token-balance-check", optionId: "token-balances" },
      ],
      artifactUrl: "https://github.com/example/solana-lookup",
    },
    config,
    now: new Date((active.cutoffAt + 500) * 1000),
  });
  assert.equal(replayAfterCutoff.ok, true);
  if (replayAfterCutoff.ok) {
    assert.equal(replayAfterCutoff.status, 200);
    assert.deepEqual(replayAfterCutoff.data, created[0].data);
  }

  // 3. Same key with different payload -> 409 IDEMPOTENCY_CONFLICT
  const conflict = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: winningKey,
    body: {
      answers: [{ questionId: "account-owner", optionId: "wallet-address" }],
    },
    config,
    now: new Date((active.cutoffAt - 50) * 1000),
  });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) {
    assert.equal(conflict.status, 409);
    assert.equal(conflict.code, "IDEMPOTENCY_CONFLICT");
  }

  // 4. Unlock retake -> exact cutoff second (==) must be rejected (strict <), before cutoff succeeds (attempt 2)
  store.unlockRetake(active.address);
  const atCutoff = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: payload1,
    config,
    now: new Date(active.cutoffAt * 1000),
  });
  assert.equal(atCutoff.ok, false);
  if (!atCutoff.ok) assert.equal(atCutoff.code, "SUBMISSION_CLOSED");

  // 5. Withdrawal accelerates cutoff -> submission rejected even before original course deadline
  chain.commitments.set(wallet.address, {
    ...active,
    cutoffAt: active.lockedAt + 300,
    withdrawnAt: active.lockedAt + 300,
  });
  const afterWithdraw = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: payload1,
    config,
    now: new Date((active.lockedAt + 301) * 1000),
  });
  assert.equal(afterWithdraw.ok, false);
  if (!afterWithdraw.ok) assert.equal(afterWithdraw.code, "SUBMISSION_CLOSED");

  // 6. Restore unwithdrawn active commitment -> attempt 2 accepted, attempt 3 rejected (ATTEMPT_LIMIT_REACHED)
  chain.commitments.set(wallet.address, active);
  const attempt2 = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: payload1,
    config,
    now: new Date((active.cutoffAt - 10) * 1000),
  });
  assert.equal(attempt2.ok, true);
  if (attempt2.ok) {
    assert.equal(attempt2.status, 201);
    assert.equal(attempt2.data.attempt, 2);
    assertMatchesOpenApiSchema("SubmissionReceipt", attempt2.data);
  }

  const attempt3 = await recordLearnerSubmission(chain, store, {
    wallet: wallet.address,
    idempotencyKey: randomUUID(),
    body: payload1,
    config,
    now: new Date((active.cutoffAt - 5) * 1000),
  });
  assert.equal(attempt3.ok, false);
  if (!attempt3.ok) {
    assert.equal(attempt3.status, 409);
    assert.equal(attempt3.code, "ATTEMPT_LIMIT_REACHED");
  }
});

test("Ops, Reminders, Reconciliation, and Client Anchor Settle Transaction Builder", async () => {
  const { cohort, config } = createTestCohortAndConfig();
  const wallet = createTestWallet();
  const active = createActiveCommitment(cohort, wallet.address);

  // Reminders: H-24h triggers both CUTOFF_72H and CUTOFF_24H
  const cutoffReminders = evaluateDueReminders(active, cohort, active.cutoffAt - 12 * 3600);
  assert.deepEqual(
    cutoffReminders.map((r) => r.type),
    ["CUTOFF_72H", "CUTOFF_24H"],
  );

  // Review SLA alerts at 37h past cutoff
  const slaReminders = evaluateDueReminders(active, cohort, active.cutoffAt + 37 * 3600);
  assert.deepEqual(
    slaReminders.map((r) => r.type),
    ["REVIEW_SLA_24H", "REVIEW_SLA_36H"],
  );

  // Balance reconciliation across settled pass, settled fail, and active
  const recon = reconcileCohortCommitments([
    active,
    {
      ...active,
      address: "PassAddr",
      state: "SETTLED",
      outcome: "PASS",
      funds: { refund: BigInt("20000000"), slash: BigInt("0") },
    },
    {
      ...active,
      address: "FailAddr",
      state: "FINAL",
      outcome: "FAIL",
      funds: { refund: BigInt("10000000"), slash: BigInt("10000000") },
    },
  ]);
  assert.equal(recon.mismatchCommitments.length, 0);
  assert.equal(recon.totalRefund + recon.totalSlash, BigInt("40000000"));

  // Client settleCommitment tx includes idempotent ATA instructions + exact IDL discriminator
  const courseRes = await getPublishedCourse(new FakeChainClient(cohort, cohort.enrollmentOpensAt), config);
  assert(courseRes.ok);
  const passTx = buildSettleCommitmentTransaction(
    courseRes.data.cohort,
    wallet.address,
    BigInt(0),
  );
  // 1 learner ATA idempotent + 1 settle_commitment instruction
  assert.equal(passTx.instructions.length, 2);
  assert.equal(passTx.instructions[1].keys[7].pubkey.toBase58(), cohort.programId);

  const failTx = buildSettleCommitmentTransaction(
    courseRes.data.cohort,
    wallet.address,
    BigInt("10000000"),
  );
  // 1 learner ATA idempotent + 1 slash ATA idempotent + 1 settle_commitment instruction
  assert.equal(failTx.instructions.length, 3);
  assert.notEqual(failTx.instructions[2].keys[7].pubkey.toBase58(), cohort.programId);

  // Worker retry with exponential backoff on transient RPC errors
  const delays: number[] = [];
  let calls = 0;
  const retried = await executeWithRetry(
    async () => {
      calls += 1;
      if (calls < 3) throw new Error("429 Too Many Requests: RPC timeout");
      return "sig-ok";
    },
    {
      maxAttempts: 3,
      baseDelayMs: 100,
      maxDelayMs: 1000,
      sleep: async (ms) => {
        delays.push(ms);
      },
    },
  );
  assert.equal(retried.value, "sig-ok");
  assert.equal(retried.attempts, 3);
  assert.deepEqual(delays, [100, 200]);

  // Deterministic on-chain errors fail fast without wasting retries
  let deterministicCalls = 0;
  await assert.rejects(
    executeWithRetry(
      async () => {
        deterministicCalls += 1;
        throw new Error("AnchorError: CommitmentNotFinal");
      },
      { maxAttempts: 3, baseDelayMs: 100, sleep: async () => {} },
    ),
    (err: unknown) => err instanceof RetryExhaustedError && err.attempts === 1,
  );
  assert.equal(deterministicCalls, 1);

  // Cross-cycle cooldown guard & max attempt cap
  const baseTime = new Date("2027-01-16T00:00:00Z");
  assert.equal(shouldAttemptJobNow(null, baseTime), true);
  assert.equal(
    shouldAttemptJobNow({ status: "CONFIRMED", attempts: 1, updatedAt: baseTime }, baseTime),
    false,
  );
  assert.equal(
    shouldAttemptJobNow(
      { status: "FAILED", attempts: 2, updatedAt: baseTime },
      new Date(baseTime.getTime() + 30_000),
    ),
    false,
  );
  assert.equal(
    shouldAttemptJobNow(
      { status: "FAILED", attempts: 2, updatedAt: baseTime },
      new Date(baseTime.getTime() + 60_000),
    ),
    true,
  );
  assert.equal(
    shouldAttemptJobNow(
      { status: "FAILED", attempts: 12, updatedAt: baseTime },
      new Date(baseTime.getTime() + 86_400_000),
    ),
    false,
  );
});
