import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";
import type { PrivateLearningReader, SubmissionSummaryRow } from "../lib/server/commitment-service";
import { DEFAULT_COURSE_META, DEFAULT_PROGRAM_ID, type ServerConfig } from "../lib/server/config";
import {
  type ChainClient,
  ChainUnavailableError,
  type OnChainBonusClaim,
  type OnChainCohortState,
  type OnChainCommitment,
  deriveBonusPoolPda,
  deriveCommitmentPda,
} from "../lib/server/solana";

const openApiRaw = readFileSync(
  new URL("../../../contracts/lock-in-phase-a.openapi.yaml", import.meta.url),
  "utf8",
);
const openApiDoc = parse(openApiRaw) as {
  components: { schemas: Record<string, unknown> };
};

const schemaRoot = "urn:lock-in:phase-a:test";
const ajv = new Ajv2020({ allErrors: true, strictTypes: false });
addFormats(ajv);

function rewriteRefs(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(rewriteRefs);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, child]) => [
      key,
      key === "$ref" && typeof child === "string"
        ? child.replace("#/components/schemas/", `${schemaRoot}#/$defs/`)
        : rewriteRefs(child),
    ]),
  );
}

ajv.addSchema({
  $id: schemaRoot,
  $defs: rewriteRefs(openApiDoc.components.schemas),
});

export function assertMatchesOpenApiSchema(schemaName: string, value: unknown): void {
  const schema = openApiDoc.components.schemas[schemaName];
  assert(schema, `Unknown OpenAPI schema ${schemaName}`);
  const validate = ajv.compile(rewriteRefs(schema) as object);
  const ok = validate(value);
  assert(ok, `Schema ${schemaName} failed: ${ajv.errorsText(validate.errors)}`);
}

export function createTestWallet() {
  const pair = generateKeyPairSync("ed25519");
  const spki = pair.publicKey.export({ format: "der", type: "spki" }) as Buffer;
  // Last 32 bytes of Ed25519 SPKI DER are the raw public key bytes.
  const rawPubkey = spki.subarray(spki.length - 32);
  const publicKey = new PublicKey(rawPubkey);
  const address = publicKey.toBase58();

  return {
    address,
    publicKey,
    signMessageBase64(message: string): string {
      const signature = sign(null, Buffer.from(message, "utf8"), pair.privateKey);
      return signature.toString("base64");
    },
  };
}

export class FakeChainClient implements ChainClient {
  cohort: OnChainCohortState | null;
  permits = new Set<string>();
  commitments = new Map<string, OnChainCommitment>();
  bonusClaims = new Map<string, OnChainBonusClaim>();
  nowUnix: number;
  failRpc = false;

  constructor(cohort: OnChainCohortState | null, nowUnix: number) {
    this.cohort = cohort;
    this.nowUnix = nowUnix;
  }

  async getCohort(_cohortAddress: string): Promise<OnChainCohortState | null> {
    if (this.failRpc) throw new ChainUnavailableError("Simulated RPC outage");
    return this.cohort;
  }

  async getPermitAndCommitment(
    _cohortAddress: string,
    wallet: string,
  ): Promise<{ hasPermit: boolean; commitment: OnChainCommitment | null }> {
    if (this.failRpc) throw new ChainUnavailableError("Simulated RPC outage");
    return {
      hasPermit: this.permits.has(wallet),
      commitment: this.commitments.get(wallet) ?? null,
    };
  }

  async getBonusClaim(
    _cohortAddress: string,
    commitmentAddress: string,
  ): Promise<OnChainBonusClaim | null> {
    if (this.failRpc) throw new ChainUnavailableError("Simulated RPC outage");
    return this.bonusClaims.get(commitmentAddress) ?? null;
  }

  async getChainUnixTime(): Promise<number> {
    if (this.failRpc) throw new ChainUnavailableError("Simulated RPC outage");
    return this.nowUnix;
  }
}

export class MemoryPrivateLearningReader implements PrivateLearningReader {
  submissions = new Map<string, SubmissionSummaryRow[]>();
  reasons = new Map<string, string>();

  async getSubmissions(commitmentAddress: string): Promise<SubmissionSummaryRow[]> {
    return this.submissions.get(commitmentAddress) ?? [];
  }

  async getLatestDecisionReason(commitmentAddress: string): Promise<string | null> {
    return this.reasons.get(commitmentAddress) ?? null;
  }
}

export function createTestCohortAndConfig(): {
  cohort: OnChainCohortState;
  config: ServerConfig;
} {
  const policyAddress = Keypair.generate().publicKey.toBase58();
  const cohort: OnChainCohortState = {
    programId: DEFAULT_PROGRAM_ID,
    cohortAddress: policyAddress,
    cohortId: "d36650cf-1497-4f5a-8b15-2fc7d28db6e4",
    operator: Keypair.generate().publicKey.toBase58(),
    testMint: Keypair.generate().publicKey.toBase58(),
    tokenProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    principal: BigInt("20000000"),
    slashBps: 5000,
    slashDestination: Keypair.generate().publicKey.toBase58(),
    enrollmentOpensAt: 1_798_761_600, // 2027-01-01T00:00:00Z
    enrollmentClosesAt: 1_798_848_000, // 2027-01-02T00:00:00Z
    courseDeadlineAt: 1_799_971_200, // 2027-01-15T00:00:00Z
    reviewSeconds: 172_800,
    appealSeconds: 259_200,
    appealReviewSeconds: 259_200,
    enrollmentCap: 30,
    rubricVersion: "solana-foundations-v1",
    verifier: Keypair.generate().publicKey.toBase58(),
    appealReviewer: Keypair.generate().publicKey.toBase58(),
    enrolledCount: 1,
    enrollmentPaused: false,
  };

  const config: ServerConfig = {
    mode: "live",
    cluster: "devnet",
    rpcUrl: "https://api.devnet.solana.com",
    programId: cohort.programId,
    cohortAddress: cohort.cohortAddress,
    testMint: cohort.testMint,
    appOrigin: "http://localhost:3000",
    databaseUrl: "",
    sessionSecret: "test-session-secret",
    reminderWebhookUrl: "",
    credentialIssuerAddress: "",
    credentialApprovedIssuers: [],
    credentialIssuerSecretKey: "",
    sessionTtlSeconds: 7 * 24 * 3600,
    challengeTtlSeconds: 300,
    course: { ...DEFAULT_COURSE_META },
  };

  return { cohort, config };
}

export function createTestV2CohortAndConfig(): {
  cohort: OnChainCohortState;
  config: ServerConfig;
} {
  const { cohort: base, config } = createTestCohortAndConfig();
  const programId = new PublicKey(base.programId);
  const policyPubkey = new PublicKey(base.cohortAddress);
  const bonusPoolPubkey = deriveBonusPoolPda(programId, policyPubkey);
  const latestReviewEnd =
    base.courseDeadlineAt + base.reviewSeconds + base.appealSeconds + base.appealReviewSeconds;

  const cohort: OnChainCohortState = {
    ...base,
    slashDestination: bonusPoolPubkey.toBase58(),
    enrolledCount: 3,
    policyVersion: "v2",
    v2: {
      maxSlashBps: 5000,
      reserve: Keypair.generate().publicKey.toBase58(),
      feeDestination: null,
      protocolFeeBps: 0,
      bonusCapBps: 2000,
      poolFinalizeDeadlineAt: latestReviewEnd + 86_400,
      claimDurationSeconds: 604_800,
      bonusPool: {
        address: bonusPoolPubkey.toBase58(),
        vaultAddress: Keypair.generate().publicKey.toBase58(),
        policy: base.cohortAddress,
        status: "OPEN",
        settledCount: 2,
        passingStakeTotal: BigInt("40000000"),
        slashRecorded: BigInt("10000000"),
        feeAmount: BigInt("0"),
        bonusBudget: BigInt("0"),
        bonusPaid: BigInt("0"),
        snapshotAt: null,
        claimDeadlineAt: null,
      },
    },
  };

  return { cohort, config };
}

export function createActiveCommitment(
  cohort: OnChainCohortState,
  learnerAddress: string,
): OnChainCommitment {
  const address = deriveCommitmentPda(
    new PublicKey(cohort.programId),
    new PublicKey(cohort.cohortAddress),
    new PublicKey(learnerAddress),
  ).toBase58();

  return {
    address,
    policyAddress: cohort.cohortAddress,
    learner: learnerAddress,
    principal: cohort.principal,
    state: "ACTIVE",
    outcome: null,
    funds: null,
    lockedAt: cohort.enrollmentOpensAt + 3600,
    cutoffAt: cohort.courseDeadlineAt,
    reviewDueAt: cohort.courseDeadlineAt + cohort.reviewSeconds,
    finalizedAt: null,
    settledAt: null,
    withdrawnAt: null,
    appealClosesAt: null,
    appealReviewDueAt: null,
  };
}
