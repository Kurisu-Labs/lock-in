import { PublicKey } from "@solana/web3.js";
import type { components } from "../generated/phase-a";
import {
  type AuthStore,
  PostgresAuthStore,
  extractSessionCookieToken,
  resolveWalletSession,
} from "./auth";
import { type ServerConfig, getServerConfig } from "./config";
import { toRfc3339Seconds } from "./crypto";
import { getDbPool } from "./db";
import {
  CHALLENGE_ID,
  CHALLENGE_SLUG,
  CHALLENGE_TITLE,
  REQUIRED_DISTINCT_COURSES,
  SOLANA_ESCROW_AUDIT_CHALLENGE,
} from "./escrow-audit-challenge";
import { apiError, apiJson } from "./http";
import {
  type ApprovedCohortCourseMapping,
  type PassProofChainReader,
  SolanaPassProofChainReader,
  buildApprovedCohortMappings,
} from "./pass-proof";
import { deriveCommitmentPda } from "./solana";

export type ChallengeEligibilityDto = components["schemas"]["ChallengeEligibilityResponse"];
export type CountedCompletionCourseDto = components["schemas"]["CountedCompletionCourse"];
export type ChallengeContentDto = components["schemas"]["ChallengeContentResponse"];

type ReputationChainReader = Pick<
  PassProofChainReader,
  "getPolicyMeta" | "getCommitmentByAddress"
>;

export interface ReputationDependencies {
  config: ServerConfig;
  approvedCohorts?: readonly ApprovedCohortCourseMapping[];
  getAuthStore(): AuthStore;
  getChainReader(): ReputationChainReader;
}

function defaultDependencies(): ReputationDependencies {
  const config = getServerConfig();
  return {
    config,
    getAuthStore: () => new PostgresAuthStore(getDbPool()),
    getChainReader: () => new SolanaPassProofChainReader(config.rpcUrl, config.programId),
  };
}

function dedupeApprovedMappings(
  mappings: readonly ApprovedCohortCourseMapping[],
): ApprovedCohortCourseMapping[] {
  const seenPolicies = new Set<string>();
  const unique: ApprovedCohortCourseMapping[] = [];
  for (const mapping of mappings) {
    if (!mapping.policyAddress || seenPolicies.has(mapping.policyAddress)) {
      continue;
    }
    seenPolicies.add(mapping.policyAddress);
    unique.push(mapping);
  }
  return unique;
}

export async function evaluateWalletChallengeEligibility(
  wallet: string,
  dependencies: ReputationDependencies,
): Promise<ChallengeEligibilityDto> {
  const { config } = dependencies;
  const approvedMappings = dedupeApprovedMappings(
    dependencies.approvedCohorts ?? buildApprovedCohortMappings(config),
  );

  if (approvedMappings.length === 0) {
    throw new Error("No approved cohort policy mappings are configured for challenge eligibility.");
  }

  const programId = new PublicKey(config.programId);
  const walletPubkey = new PublicKey(wallet);
  const reader = dependencies.getChainReader();

  const verifiedMatches: CountedCompletionCourseDto[] = [];

  for (const mapping of approvedMappings) {
    const policyPubkey = new PublicKey(mapping.policyAddress);
    const expectedCommitmentAddress = deriveCommitmentPda(
      programId,
      policyPubkey,
      walletPubkey,
    ).toBase58();

    const [policyMeta, commitment] = await Promise.all([
      reader.getPolicyMeta(mapping.policyAddress),
      reader.getCommitmentByAddress(expectedCommitmentAddress),
    ]);

    if (!policyMeta) {
      throw new Error(`Approved prerequisite policy ${mapping.policyAddress} is unavailable.`);
    }

    if (
      mapping.cohortId &&
      mapping.cohortId.toLowerCase() !== policyMeta.cohortId.toLowerCase()
    ) {
      continue;
    }

    const isVerifiedPass =
      commitment?.address === expectedCommitmentAddress &&
      commitment.policyAddress === mapping.policyAddress &&
      commitment.learner === wallet &&
      (commitment.state === "FINAL" || commitment.state === "SETTLED") &&
      commitment.outcome === "PASS";

    if (!isVerifiedPass || !commitment) {
      continue;
    }

    const finalizedSec = commitment.finalizedAt ?? commitment.settledAt ?? commitment.lockedAt;
    verifiedMatches.push({
      courseId: mapping.courseId,
      courseTitle: mapping.courseTitle,
      policyAddress: mapping.policyAddress,
      commitmentAddress: commitment.address,
      finalizedAt: toRfc3339Seconds(finalizedSec),
    });
  }

  // Deduplicate strictly by normalized courseId so passing the same course across multiple
  // approved cohorts counts once toward the distinct-course threshold.
  const byCourseId = new Map<string, CountedCompletionCourseDto[]>();
  for (const item of verifiedMatches) {
    const key = item.courseId.toLowerCase();
    const list = byCourseId.get(key) ?? [];
    list.push(item);
    byCourseId.set(key, list);
  }

  const countedCourses: CountedCompletionCourseDto[] = [];
  let duplicateCompletionsExcluded = 0;

  for (const group of byCourseId.values()) {
    group.sort((a, b) => {
      const timeCmp = a.finalizedAt.localeCompare(b.finalizedAt);
      return timeCmp !== 0 ? timeCmp : a.commitmentAddress.localeCompare(b.commitmentAddress);
    });
    countedCourses.push(group[0]);
    if (group.length > 1) {
      duplicateCompletionsExcluded += group.length - 1;
    }
  }

  countedCourses.sort((a, b) => {
    const timeCmp = a.finalizedAt.localeCompare(b.finalizedAt);
    return timeCmp !== 0 ? timeCmp : a.courseId.localeCompare(b.courseId);
  });

  const qualifiedCount = countedCourses.length;
  const remainingRequired = Math.max(0, REQUIRED_DISTINCT_COURSES - qualifiedCount);
  const eligible = qualifiedCount >= REQUIRED_DISTINCT_COURSES;

  const requirementMessage = eligible
    ? `Your wallet meets the ${REQUIRED_DISTINCT_COURSES} distinct approved course PASS requirement.`
    : duplicateCompletionsExcluded > 0
      ? `Pass ${remainingRequired} more distinct approved course${remainingRequired === 1 ? "" : "s"} to unlock this challenge (${duplicateCompletionsExcluded} duplicate same-course PASS excluded).`
      : `Pass ${remainingRequired} more distinct approved course${remainingRequired === 1 ? "" : "s"} to unlock this internal challenge.`;

  return {
    challengeId: CHALLENGE_ID,
    slug: CHALLENGE_SLUG,
    title: CHALLENGE_TITLE,
    requiredDistinctCourses: REQUIRED_DISTINCT_COURSES,
    qualifiedCount,
    remainingRequired,
    duplicateCompletionsExcluded,
    eligible,
    countedCourses,
    requirementMessage,
  };
}

async function withReputationSession(
  cookieHeader: string | null,
  dependencies: ReputationDependencies,
  respond: (wallet: string) => Promise<Response>,
): Promise<Response> {
  if (!extractSessionCookieToken(cookieHeader)) {
    return apiError(401, "UNAUTHENTICATED", "Sign in with your wallet.");
  }

  try {
    const wallet = await resolveWalletSession(
      dependencies.getAuthStore(),
      cookieHeader,
      dependencies.config.sessionSecret,
    );
    if (!wallet) {
      return apiError(401, "UNAUTHENTICATED", "Sign in with your wallet.");
    }
    return await respond(wallet);
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Challenge eligibility is temporarily unavailable.",
    );
  }
}

export function respondToChallengeEligibility(
  cookieHeader: string | null,
  dependencies: ReputationDependencies = defaultDependencies(),
): Promise<Response> {
  return withReputationSession(cookieHeader, dependencies, async (wallet) => {
    const eligibility = await evaluateWalletChallengeEligibility(wallet, dependencies);
    return apiJson(eligibility);
  });
}

export function respondToChallengeContent(
  cookieHeader: string | null,
  slug: string,
  dependencies: ReputationDependencies = defaultDependencies(),
): Promise<Response> {
  return withReputationSession(cookieHeader, dependencies, async (wallet) => {
    if (slug !== CHALLENGE_SLUG) {
      return apiError(404, "CHALLENGE_NOT_FOUND", "Challenge not found.");
    }

    const eligibility = await evaluateWalletChallengeEligibility(wallet, dependencies);
    if (!eligibility.eligible) {
      return apiError(
        403,
        "CHALLENGE_LOCKED",
        `Two distinct approved course PASS outcomes are required to open this challenge (${eligibility.qualifiedCount} of ${eligibility.requiredDistinctCourses} verified).`,
      );
    }

    return apiJson(SOLANA_ESCROW_AUDIT_CHALLENGE);
  });
}
