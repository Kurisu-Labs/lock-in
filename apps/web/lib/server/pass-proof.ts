import { type BorshInstructionCoder, Program } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import lockInIdl from "../../../../contracts/anchor/lock_in.json";
import type { LockIn } from "../../../../contracts/anchor/lock_in";
import httpFixtures from "../../../../contracts/fixtures/http.json";
import { type ServerConfig, getServerConfig } from "./config";
import { bytes16ToUuid, toRfc3339Seconds } from "./crypto";
import { type Queryable, getDbPool } from "./db";
import {
  ChainUnavailableError,
  type OnChainCommitment,
  type OnChainCommitmentState,
  type OnChainOutcome,
  deriveCommitmentPda,
  deriveHybridPolicyV2Pda,
  deriveOpenCoursePolicyV2Pda,
  derivePolicyPda,
  derivePolicyV2Pda,
  deriveSelfPacedPolicyV2Pda,
} from "./solana";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PassResolutionSource = "INITIAL_REVIEW" | "APPEAL_OVERTURNED" | "ON_CHAIN_CONFIRMED";

export interface ApprovedCohortCourseMapping {
  policyAddress: string;
  cohortId?: string;
  courseId: string;
  courseTitle: string;
  courseUrl: string;
}

export interface PassProofRecord {
  proofId: string;
  commitmentAddress: string;
  policyAddress: string;
  cohortId: string;
  courseId: string;
  courseTitle: string;
  courseUrl: string;
  rubricVersion: string;
  learnerWallet: string;
  cluster: "devnet";
  commitmentState: "FINAL" | "SETTLED";
  outcome: "PASS";
  resolutionSource: PassResolutionSource;
  finalizedAt: string;
  settledAt: string | null;
  decisionTxSignature: string | null;
  commitmentExplorerUrl: string;
  decisionTxExplorerUrl: string | null;
}

export type PassProofLookupResult =
  | { status: "VERIFIED"; proof: PassProofRecord }
  | {
      status: "NOT_PASSED";
      commitmentAddress: string;
      commitmentState: OnChainCommitmentState;
      outcome: OnChainOutcome | null;
      commitmentExplorerUrl: string;
    }
  | { status: "NOT_FOUND"; requestedId: string }
  | { status: "UNAVAILABLE"; message: string };

export interface ConfirmedPassDecisionRow {
  id: string;
  commitmentAddress: string;
  action: "RECORD_PASS" | "RESOLVE_APPEAL";
  outcome: "PASS";
  txSignature: string | null;
  rubricVersion: string;
}

export interface PassProofChainReader {
  getCommitmentByAddress(commitmentAddress: string): Promise<OnChainCommitment | null>;
  getPolicyMeta(policyAddress: string): Promise<{ cohortId: string; rubricVersion: string } | null>;
  findPassDecisionTransaction?(
    commitmentAddress: string,
  ): Promise<{ signature: string; source: PassResolutionSource } | null>;
}

export interface PassProofDecisionReader {
  findConfirmedPassByCommitment(
    commitmentAddress: string,
  ): Promise<ConfirmedPassDecisionRow | null>;
  findConfirmedPassByDecisionId(decisionId: string): Promise<ConfirmedPassDecisionRow | null>;
}

export type PassProofConnectionLike = Pick<
  Connection,
  "getAccountInfo" | "getSignaturesForAddress" | "getTransaction"
>;

export function buildDevnetAddressExplorerUrl(address: string): string {
  return `https://explorer.solana.com/address/${encodeURIComponent(address)}?cluster=devnet`;
}

export function buildDevnetTxExplorerUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`;
}

function parseCanonicalPublicKey(value: string): PublicKey | null {
  try {
    const pubkey = new PublicKey(value);
    return pubkey.toBase58() === value ? pubkey : null;
  } catch {
    return null;
  }
}

function getIdlAccountDiscriminator(accountName: string): Buffer {
  const entry = lockInIdl.accounts.find((item) => item.name === accountName);
  if (!entry) {
    throw new Error(`Account "${accountName}" not found in contracts/anchor/lock_in.json`);
  }
  return Buffer.from(entry.discriminator);
}

function getIdlCommitmentAccountIndex(instructionName: string): number {
  const entry = lockInIdl.instructions.find((item) => item.name === instructionName);
  if (!entry) {
    throw new Error(`Instruction "${instructionName}" not found in contracts/anchor/lock_in.json`);
  }
  const index = entry.accounts.findIndex((account) => account.name === "commitment");
  if (index < 0) {
    throw new Error(`Instruction "${instructionName}" has no commitment account in IDL`);
  }
  return index;
}

const COMMITMENT_DISC = getIdlAccountDiscriminator("Commitment");
const POLICY_V1_DISC = getIdlAccountDiscriminator("CohortPolicy");
const POLICY_V2_DISC = getIdlAccountDiscriminator("CohortPolicyV2");

const PASS_DECISION_INSTRUCTION_META: Record<
  string,
  { source: PassResolutionSource; commitmentAccountIndex: number; requiresPassOutcome: boolean }
> = {
  recordPass: {
    source: "INITIAL_REVIEW",
    commitmentAccountIndex: getIdlCommitmentAccountIndex("record_pass"),
    requiresPassOutcome: false,
  },
  recordPassV2: {
    source: "INITIAL_REVIEW",
    commitmentAccountIndex: getIdlCommitmentAccountIndex("record_pass_v2"),
    requiresPassOutcome: false,
  },
  resolveAppeal: {
    source: "APPEAL_OVERTURNED",
    commitmentAccountIndex: getIdlCommitmentAccountIndex("resolve_appeal"),
    requiresPassOutcome: true,
  },
  resolveAppealV2: {
    source: "APPEAL_OVERTURNED",
    commitmentAccountIndex: getIdlCommitmentAccountIndex("resolve_appeal_v2"),
    requiresPassOutcome: true,
  },
};

function bnToBigInt(value: { toString(): string }): bigint {
  return BigInt(value.toString());
}

function bnToNumber(value: { toNumber(): number }): number {
  return value.toNumber();
}

function mapAnchorState(raw: Record<string, unknown>): OnChainCommitmentState {
  if ("active" in raw) return "ACTIVE";
  if ("provisionalFail" in raw) return "PROVISIONAL_FAIL";
  if ("appealed" in raw) return "APPEALED";
  if ("final" in raw) return "FINAL";
  if ("settled" in raw) return "SETTLED";
  throw new Error(`Unknown Anchor CommitmentState variant: ${JSON.stringify(raw)}`);
}

function mapAnchorOutcome(raw: Record<string, unknown> | null): OnChainOutcome | null {
  if (!raw) return null;
  if ("pass" in raw) return "PASS";
  if ("fail" in raw) return "FAIL";
  if ("cancelled" in raw) return "CANCELLED";
  throw new Error(`Unknown Anchor Outcome variant: ${JSON.stringify(raw)}`);
}

export function buildApprovedCohortMappings(
  config: ServerConfig,
  rawExtraMappingsJson: string | undefined = process.env.LOCKIN_VERIFIED_COHORT_COURSES_JSON,
): ApprovedCohortCourseMapping[] {
  const mappings: ApprovedCohortCourseMapping[] = [];

  if (config.cohortAddress && parseCanonicalPublicKey(config.cohortAddress)) {
    mappings.push({
      policyAddress: config.cohortAddress,
      courseId: config.course.courseId,
      courseTitle: config.course.title,
      courseUrl: config.course.courseUrl,
    });
  }

  const trimmed = rawExtraMappingsJson?.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== "object") continue;
          const record = item as Record<string, unknown>;
          const policyAddress =
            typeof record.policyAddress === "string" && parseCanonicalPublicKey(record.policyAddress)
              ? record.policyAddress
              : null;
          // Every approved mapping must bind to a canonical policyAddress (cohortId UUID alone is never unique on-chain).
          if (!policyAddress) continue;
          let cohortId: string | undefined;
          if (record.cohortId !== undefined && record.cohortId !== null) {
            if (typeof record.cohortId !== "string" || !UUID_RE.test(record.cohortId)) {
              continue;
            }
            cohortId = record.cohortId.toLowerCase();
          }
          if (
            typeof record.courseId === "string" &&
            record.courseId.trim().length > 0 &&
            typeof record.courseTitle === "string" &&
            record.courseTitle.trim().length > 0 &&
            typeof record.courseUrl === "string" &&
            record.courseUrl.trim().length > 0
          ) {
            mappings.push({
              policyAddress,
              cohortId,
              courseId: record.courseId.trim(),
              courseTitle: record.courseTitle.trim(),
              courseUrl: record.courseUrl.trim(),
            });
          }
        }
      }
    } catch {
      // Ignore malformed optional env JSON; never fall back to unmapped cohorts.
    }
  }

  return mappings;
}

export function findApprovedCourseForCohort(
  mappings: readonly ApprovedCohortCourseMapping[],
  policyAddress: string,
  cohortId: string,
): ApprovedCohortCourseMapping | null {
  if (!parseCanonicalPublicKey(policyAddress)) {
    return null;
  }
  const normalizedCohortId = cohortId.toLowerCase();
  for (const mapping of mappings) {
    if (!parseCanonicalPublicKey(mapping.policyAddress)) {
      continue;
    }
    if (mapping.policyAddress !== policyAddress) {
      continue;
    }
    if (mapping.cohortId && mapping.cohortId.toLowerCase() !== normalizedCohortId) {
      continue;
    }
    return mapping;
  }
  return null;
}

export class SolanaPassProofChainReader implements PassProofChainReader {
  private readonly connection: PassProofConnectionLike;
  private readonly program: Program<LockIn>;
  private readonly programId: PublicKey;

  constructor(
    rpcUrl: string,
    programIdOverride?: string,
    connectionOverride?: PassProofConnectionLike,
  ) {
    const connection = connectionOverride ?? new Connection(rpcUrl, "confirmed");
    this.connection = connection;
    const idl = programIdOverride
      ? ({ ...lockInIdl, address: programIdOverride } as LockIn)
      : (lockInIdl as LockIn);
    this.program = new Program<LockIn>(idl, { connection: connection as Connection });
    this.programId = this.program.programId;
  }

  async getCommitmentByAddress(commitmentAddress: string): Promise<OnChainCommitment | null> {
    const pubkey = parseCanonicalPublicKey(commitmentAddress);
    if (!pubkey) return null;

    try {
      const info = await this.connection.getAccountInfo(pubkey, "confirmed");
      if (!info) return null;
      // Enforce program ownership and official Commitment PDA before decoding.
      if (!info.owner.equals(this.programId)) return null;
      if (info.data.length < 8 || !info.data.subarray(0, 8).equals(COMMITMENT_DISC)) {
        return null;
      }

      const raw = this.program.coder.accounts.decode("commitment", info.data) as Awaited<
        ReturnType<typeof this.program.account.commitment.fetch>
      >;
      const expectedPda = deriveCommitmentPda(this.programId, raw.policy, raw.learner);
      if (!expectedPda.equals(pubkey)) {
        return null;
      }

      return {
        address: pubkey.toBase58(),
        policyAddress: raw.policy.toBase58(),
        learner: raw.learner.toBase58(),
        principal: bnToBigInt(raw.principal),
        state: mapAnchorState(raw.state as Record<string, unknown>),
        outcome: mapAnchorOutcome(raw.outcome as Record<string, unknown> | null),
        funds: raw.funds
          ? {
              refund: bnToBigInt(raw.funds.refund),
              slash: bnToBigInt(raw.funds.slash),
            }
          : null,
        lockedAt: bnToNumber(raw.lockedAt),
        cutoffAt: bnToNumber(raw.cutoffAt),
        reviewDueAt: bnToNumber(raw.reviewDueAt),
        finalizedAt: raw.finalizedAt ? bnToNumber(raw.finalizedAt) : null,
        settledAt: raw.settledAt ? bnToNumber(raw.settledAt) : null,
        withdrawnAt: raw.withdrawnAt ? bnToNumber(raw.withdrawnAt) : null,
        appealClosesAt: raw.appealClosesAt ? bnToNumber(raw.appealClosesAt) : null,
        appealReviewDueAt: raw.appealReviewDueAt ? bnToNumber(raw.appealReviewDueAt) : null,
      };
    } catch (error) {
      throw new ChainUnavailableError(
        "Failed to fetch commitment account from Solana Devnet.",
        error,
      );
    }
  }

  async getPolicyMeta(
    policyAddress: string,
  ): Promise<{ cohortId: string; rubricVersion: string } | null> {
    const pubkey = parseCanonicalPublicKey(policyAddress);
    if (!pubkey) return null;

    try {
      const info = await this.connection.getAccountInfo(pubkey, "confirmed");
      if (!info?.owner.equals(this.programId) || info.data.length < 8) {
        return null;
      }
      const disc = info.data.subarray(0, 8);
      if (disc.equals(POLICY_V1_DISC)) {
        const decoded = this.program.coder.accounts.decode("cohortPolicy", info.data) as {
          operator: PublicKey;
          config: { cohortId: number[]; rubricVersion: string };
        };
        const cohortId = bytes16ToUuid(decoded.config.cohortId);
        const expectedPda = derivePolicyPda(this.programId, decoded.operator, cohortId);
        if (!expectedPda.equals(pubkey)) return null;
        return {
          cohortId,
          rubricVersion: decoded.config.rubricVersion,
        };
      }
      if (disc.equals(POLICY_V2_DISC)) {
        const decoded = this.program.coder.accounts.decode("cohortPolicyV2", info.data) as {
          operator: PublicKey;
          config: { cohortId: number[]; rubricVersion: string };
        };
        const cohortId = bytes16ToUuid(decoded.config.cohortId);
        const expectedPda = derivePolicyV2Pda(this.programId, decoded.operator, cohortId);
        const selfPacedPda = deriveSelfPacedPolicyV2Pda(
          this.programId,
          decoded.operator,
          cohortId,
        );
        const hybridPda = deriveHybridPolicyV2Pda(this.programId, decoded.operator, cohortId);
        const openCoursePda = deriveOpenCoursePolicyV2Pda(this.programId, decoded.operator, cohortId);
        if (
          !expectedPda.equals(pubkey) &&
          !selfPacedPda.equals(pubkey) &&
          !hybridPda.equals(pubkey) &&
          !openCoursePda.equals(pubkey)
        ) {
          return null;
        }
        return {
          cohortId,
          rubricVersion: decoded.config.rubricVersion,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  async findPassDecisionTransaction(
    commitmentAddress: string,
  ): Promise<{ signature: string; source: PassResolutionSource } | null> {
    const pubkey = parseCanonicalPublicKey(commitmentAddress);
    if (!pubkey) return null;

    try {
      const signatures = await this.connection.getSignaturesForAddress(
        pubkey,
        { limit: 20 },
        "confirmed",
      );
      for (const sigInfo of signatures) {
        if (sigInfo.err) continue;
        const tx = await this.connection.getTransaction(sigInfo.signature, {
          commitment: "confirmed",
          maxSupportedTransactionVersion: 0,
        });
        if (!tx || tx.meta?.err) continue;
        const message = tx.transaction.message;
        const accountKeys = message.getAccountKeys({
          accountKeysFromLookups: tx.meta?.loadedAddresses,
        });
        for (const ix of message.compiledInstructions) {
          const progKey = accountKeys.get(ix.programIdIndex);
          if (!progKey?.equals(this.programId)) continue;
          const data = Buffer.from(ix.data);
          if (data.length < 8) continue;

          const decoded = (this.program.coder.instruction as BorshInstructionCoder).decode(data);
          if (!decoded) continue;
          const meta = PASS_DECISION_INSTRUCTION_META[decoded.name];
          if (!meta) continue;

          // Match the exact commitment account targeted by this instruction.
          const commitmentAccountKeyIndex = ix.accountKeyIndexes[meta.commitmentAccountIndex];
          if (commitmentAccountKeyIndex === undefined) continue;
          const ixCommitmentKey = accountKeys.get(commitmentAccountKeyIndex);
          if (!ixCommitmentKey?.equals(pubkey)) continue;

          // For resolve_appeal / resolve_appeal_v2, require Outcome::Pass specifically.
          if (meta.requiresPassOutcome) {
            const outcome = (decoded.data as { outcome?: Record<string, unknown> | null }).outcome;
            if (!outcome || !("pass" in outcome)) continue;
          }

          return { signature: sigInfo.signature, source: meta.source };
        }
      }
      return null;
    } catch {
      return null;
    }
  }
}

export class PostgresPassProofDecisionReader implements PassProofDecisionReader {
  constructor(private readonly db: Queryable) {}

  async findConfirmedPassByCommitment(
    commitmentAddress: string,
  ): Promise<ConfirmedPassDecisionRow | null> {
    const res = await this.db.query<{
      id: string;
      commitment_address: string;
      action: "RECORD_PASS" | "RESOLVE_APPEAL";
      outcome: "PASS";
      tx_signature: string | null;
      rubric_version: string;
    }>(
      `
      SELECT id, commitment_address, action, outcome, tx_signature, rubric_version
      FROM review_decisions
      WHERE commitment_address = $1
        AND action IN ('RECORD_PASS', 'RESOLVE_APPEAL')
        AND outcome = 'PASS'
        AND tx_status = 'CONFIRMED'
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [commitmentAddress],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      commitmentAddress: row.commitment_address,
      action: row.action,
      outcome: row.outcome,
      txSignature: row.tx_signature,
      rubricVersion: row.rubric_version,
    };
  }

  async findConfirmedPassByDecisionId(
    decisionId: string,
  ): Promise<ConfirmedPassDecisionRow | null> {
    const res = await this.db.query<{
      id: string;
      commitment_address: string;
      action: "RECORD_PASS" | "RESOLVE_APPEAL";
      outcome: "PASS";
      tx_signature: string | null;
      rubric_version: string;
    }>(
      `
      SELECT id, commitment_address, action, outcome, tx_signature, rubric_version
      FROM review_decisions
      WHERE id = $1
        AND action IN ('RECORD_PASS', 'RESOLVE_APPEAL')
        AND outcome = 'PASS'
        AND tx_status = 'CONFIRMED'
      LIMIT 1
      `,
      [decisionId],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      commitmentAddress: row.commitment_address,
      action: row.action,
      outcome: row.outcome,
      txSignature: row.tx_signature,
      rubricVersion: row.rubric_version,
    };
  }
}

export async function resolvePassProof(params: {
  rawId: string;
  chainReader: PassProofChainReader;
  decisionReader: PassProofDecisionReader | null;
  config: ServerConfig;
  approvedCohorts?: readonly ApprovedCohortCourseMapping[];
}): Promise<PassProofLookupResult> {
  const requestedId = params.rawId.trim();
  if (!requestedId) {
    return { status: "NOT_FOUND", requestedId };
  }

  try {
    let commitmentAddress: string | null = null;
    let decisionRow: ConfirmedPassDecisionRow | null = null;

    if (UUID_RE.test(requestedId)) {
      if (!params.decisionReader) {
        return { status: "NOT_FOUND", requestedId };
      }
      decisionRow = await params.decisionReader.findConfirmedPassByDecisionId(requestedId);
      if (!decisionRow) {
        return { status: "NOT_FOUND", requestedId };
      }
      commitmentAddress = decisionRow.commitmentAddress;
    } else if (parseCanonicalPublicKey(requestedId)) {
      commitmentAddress = requestedId;
    } else {
      return { status: "NOT_FOUND", requestedId };
    }

    const commitment = await params.chainReader.getCommitmentByAddress(commitmentAddress);
    if (!commitment) {
      return { status: "NOT_FOUND", requestedId };
    }

    // Defense-in-depth: confirm commitment address matches official Lock-In Commitment PDA.
    const programPubkey = parseCanonicalPublicKey(params.config.programId);
    const policyPubkey = parseCanonicalPublicKey(commitment.policyAddress);
    const learnerPubkey = parseCanonicalPublicKey(commitment.learner);
    if (!programPubkey || !policyPubkey || !learnerPubkey) {
      return { status: "NOT_FOUND", requestedId };
    }
    const expectedCommitmentPda = deriveCommitmentPda(programPubkey, policyPubkey, learnerPubkey);
    if (expectedCommitmentPda.toBase58() !== commitment.address) {
      return { status: "NOT_FOUND", requestedId };
    }

    const policyMeta = await params.chainReader.getPolicyMeta(commitment.policyAddress);
    if (!policyMeta) {
      return { status: "NOT_FOUND", requestedId };
    }

    // Require an approved cohort -> course mapping before issuing any proof status.
    const approvedCohorts = params.approvedCohorts ?? buildApprovedCohortMappings(params.config);
    const matchedCourse = findApprovedCourseForCohort(
      approvedCohorts,
      commitment.policyAddress,
      policyMeta.cohortId,
    );
    if (!matchedCourse) {
      return { status: "NOT_FOUND", requestedId };
    }

    const commitmentExplorerUrl = buildDevnetAddressExplorerUrl(commitment.address);
    const isConfirmedPass =
      (commitment.state === "FINAL" || commitment.state === "SETTLED") &&
      commitment.outcome === "PASS";

    if (!isConfirmedPass) {
      return {
        status: "NOT_PASSED",
        commitmentAddress: commitment.address,
        commitmentState: commitment.state,
        outcome: commitment.outcome,
        commitmentExplorerUrl,
      };
    }

    const dbDecision = decisionRow
      ? decisionRow
      : params.decisionReader
        ? await params.decisionReader.findConfirmedPassByCommitment(commitment.address)
        : null;

    let decisionTxSignature = dbDecision?.txSignature ?? null;
    let resolutionSource: PassResolutionSource =
      dbDecision?.action === "RESOLVE_APPEAL"
        ? "APPEAL_OVERTURNED"
        : dbDecision?.action === "RECORD_PASS"
          ? "INITIAL_REVIEW"
          : "ON_CHAIN_CONFIRMED";

    if (!decisionTxSignature && params.chainReader.findPassDecisionTransaction) {
      const chainDecision = await params.chainReader.findPassDecisionTransaction(
        commitment.address,
      );
      if (chainDecision) {
        decisionTxSignature = chainDecision.signature;
        if (resolutionSource === "ON_CHAIN_CONFIRMED") {
          resolutionSource = chainDecision.source;
        }
      }
    }

    const finalizedTimestampSec =
      commitment.finalizedAt ?? commitment.settledAt ?? commitment.lockedAt;

    return {
      status: "VERIFIED",
      proof: {
        proofId: commitment.address,
        commitmentAddress: commitment.address,
        policyAddress: commitment.policyAddress,
        cohortId: policyMeta.cohortId,
        courseId: matchedCourse.courseId,
        courseTitle: matchedCourse.courseTitle,
        courseUrl: matchedCourse.courseUrl,
        rubricVersion: policyMeta.rubricVersion,
        learnerWallet: commitment.learner,
        cluster: params.config.cluster,
        commitmentState: commitment.state === "SETTLED" ? "SETTLED" : "FINAL",
        outcome: "PASS",
        resolutionSource,
        finalizedAt: toRfc3339Seconds(finalizedTimestampSec),
        settledAt: commitment.settledAt !== null ? toRfc3339Seconds(commitment.settledAt) : null,
        decisionTxSignature,
        commitmentExplorerUrl,
        decisionTxExplorerUrl: decisionTxSignature
          ? buildDevnetTxExplorerUrl(decisionTxSignature)
          : null,
      },
    };
  } catch (error) {
    if (error instanceof ChainUnavailableError) {
      return {
        status: "UNAVAILABLE",
        message: "Solana Devnet state is temporarily unavailable. Try again shortly.",
      };
    }
    return {
      status: "UNAVAILABLE",
      message: "Could not verify this completion record right now.",
    };
  }
}

export function resolveMockPassProof(rawId: string, config: ServerConfig): PassProofLookupResult {
  const id = rawId.trim();
  const mockPass = httpFixtures.settledPass.response.body.commitment;
  const mockAppeal = httpFixtures.appealOverturned.response.body.commitment;
  const mockCohort = httpFixtures.course.response.body.cohort;

  if (id === mockPass.address) {
    const mockTx = "5MockInitialPassTxSignature11111111111111111111111111111111111111111111111111";
    return {
      status: "VERIFIED",
      proof: {
        proofId: mockPass.address,
        commitmentAddress: mockPass.address,
        policyAddress: mockCohort.cohortAddress,
        cohortId: mockCohort.cohortId,
        courseId: config.course.courseId,
        courseTitle: config.course.title,
        courseUrl: config.course.courseUrl,
        rubricVersion: httpFixtures.course.response.body.rubricVersion,
        learnerWallet: httpFixtures.settledPass.response.body.wallet,
        cluster: "devnet",
        commitmentState: "SETTLED",
        outcome: "PASS",
        resolutionSource: "INITIAL_REVIEW",
        finalizedAt: mockPass.finalizedAt,
        settledAt: mockPass.settledAt,
        decisionTxSignature: mockTx,
        commitmentExplorerUrl: buildDevnetAddressExplorerUrl(mockPass.address),
        decisionTxExplorerUrl: buildDevnetTxExplorerUrl(mockTx),
      },
    };
  }

  if (id === "mock-appeal-pass") {
    const mockTx = "5MockAppealOverturnedTxSignature111111111111111111111111111111111111111111111";
    return {
      status: "VERIFIED",
      proof: {
        proofId: mockAppeal.address,
        commitmentAddress: mockAppeal.address,
        policyAddress: mockCohort.cohortAddress,
        cohortId: mockCohort.cohortId,
        courseId: config.course.courseId,
        courseTitle: config.course.title,
        courseUrl: config.course.courseUrl,
        rubricVersion: httpFixtures.course.response.body.rubricVersion,
        learnerWallet: httpFixtures.appealOverturned.response.body.wallet,
        cluster: "devnet",
        commitmentState: "SETTLED",
        outcome: "PASS",
        resolutionSource: "APPEAL_OVERTURNED",
        finalizedAt: mockAppeal.finalizedAt,
        settledAt: mockAppeal.settledAt,
        decisionTxSignature: mockTx,
        commitmentExplorerUrl: buildDevnetAddressExplorerUrl(mockAppeal.address),
        decisionTxExplorerUrl: buildDevnetTxExplorerUrl(mockTx),
      },
    };
  }

  if (id === "mock-fail") {
    return {
      status: "NOT_PASSED",
      commitmentAddress: httpFixtures.settledFail.response.body.commitment.address,
      commitmentState: "SETTLED",
      outcome: "FAIL",
      commitmentExplorerUrl: buildDevnetAddressExplorerUrl(
        httpFixtures.settledFail.response.body.commitment.address,
      ),
    };
  }

  return { status: "NOT_FOUND", requestedId: id };
}

export async function loadPassProofForPage(rawId: string): Promise<PassProofLookupResult> {
  const config = getServerConfig();
  if (config.mode === "mock") {
    return resolveMockPassProof(rawId, config);
  }

  const chainReader = new SolanaPassProofChainReader(config.rpcUrl, config.programId);
  const decisionReader = config.databaseUrl
    ? new PostgresPassProofDecisionReader(getDbPool())
    : null;

  return resolvePassProof({
    rawId,
    chainReader,
    decisionReader,
    config,
  });
}
