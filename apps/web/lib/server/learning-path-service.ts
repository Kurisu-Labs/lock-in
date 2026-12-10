import { PublicKey } from "@solana/web3.js";
import type { components } from "../generated/phase-a";
import {
  type AuthStore,
  PostgresAuthStore,
  extractSessionCookieToken,
  resolveWalletSession,
} from "./auth";
import {
  DEFAULT_COURSE_META,
  type ServerConfig,
  getServerConfig,
} from "./config";
import { getDbPool } from "./db";
import { apiError, apiJson } from "./http";
import {
  type ApprovedCohortCourseMapping,
  buildApprovedCohortMappings,
  findApprovedCourseForCohort,
  type PassProofChainReader,
  SolanaPassProofChainReader,
} from "./pass-proof";
import {
  SOLANA_TRANSACTION_LAB,
  SOLANA_TRANSACTION_LAB_TITLE,
} from "./solana-transaction-lab";
import { deriveCommitmentPda } from "./solana";

type LearningPathReader = Pick<
  PassProofChainReader,
  "getPolicyMeta" | "getCommitmentByAddress"
>;

interface LearningPathDependencies {
  config: ServerConfig;
  approvedCohorts?: readonly ApprovedCohortCourseMapping[];
  getAuthStore(): AuthStore;
  getChainReader(): LearningPathReader;
}

function currentDependencies(): LearningPathDependencies {
  const config = getServerConfig();
  return {
    config,
    approvedCohorts: buildApprovedCohortMappings(config),
    getAuthStore: () => new PostgresAuthStore(getDbPool()),
    getChainReader: () =>
      new SolanaPassProofChainReader(config.rpcUrl, config.programId),
  };
}

async function hasCourseOnePass(
  wallet: string,
  dependencies: LearningPathDependencies,
) {
  const { config } = dependencies;
  const approved = (dependencies.approvedCohorts ?? buildApprovedCohortMappings(config, ""))
    .filter(({ courseId }) => courseId === DEFAULT_COURSE_META.courseId);
  const policies = new Set(approved.map(({ policyAddress }) => policyAddress));
  if (policies.size === 0) {
    throw new Error("Missing Solana Foundations prerequisite policy.");
  }

  const program = new PublicKey(config.programId);
  const learner = new PublicKey(wallet);
  const reader = dependencies.getChainReader();
  const checks = await Promise.allSettled([...policies].map(async (policyAddress) => {
    const policy = new PublicKey(policyAddress);
    const commitmentAddress = deriveCommitmentPda(program, policy, learner).toBase58();
    const [policyMeta, commitment] = await Promise.all([
      reader.getPolicyMeta(policyAddress),
      reader.getCommitmentByAddress(commitmentAddress),
    ]);
    if (!policyMeta) {
      throw new Error("Solana Foundations prerequisite policy is unavailable.");
    }

    return (
      findApprovedCourseForCohort(approved, policyAddress, policyMeta.cohortId) !== null &&
      commitment?.address === commitmentAddress &&
      commitment.policyAddress === policyAddress &&
      commitment.learner === wallet &&
      (commitment.state === "FINAL" || commitment.state === "SETTLED") &&
      commitment.outcome === "PASS"
    );
  }));
  if (checks.some((check) => check.status === "fulfilled" && check.value)) return true;
  if (checks.some((check) => check.status === "rejected")) {
    throw new Error("An approved Solana Foundations policy could not be verified.");
  }
  return false;
}

async function withLearningPathSession(
  cookieHeader: string | null,
  dependencies: LearningPathDependencies,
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
      "Course access is temporarily unavailable.",
    );
  }
}

export function respondToLearningPath(
  cookieHeader: string | null,
  dependencies = currentDependencies(),
): Promise<Response> {
  return withLearningPathSession(cookieHeader, dependencies, async (wallet) => {
    const hasPass = await hasCourseOnePass(wallet, dependencies);
    const response: components["schemas"]["LearningPathResponse"] = {
      pathId: "solana-basics",
      steps: [
        {
          courseId: DEFAULT_COURSE_META.courseId,
          slug: "solana-foundations",
          title: DEFAULT_COURSE_META.title,
          status: hasPass ? "PASSED" : "AVAILABLE",
        },
        {
          courseId: SOLANA_TRANSACTION_LAB.courseId,
          slug: SOLANA_TRANSACTION_LAB.slug,
          title: SOLANA_TRANSACTION_LAB_TITLE,
          status: hasPass ? "AVAILABLE" : "LOCKED",
        },
      ],
    };
    return apiJson(response);
  });
}

export function respondToCourseLab(
  cookieHeader: string | null,
  slug: string,
  dependencies = currentDependencies(),
): Promise<Response> {
  return withLearningPathSession(cookieHeader, dependencies, async (wallet) => {
    if (slug !== SOLANA_TRANSACTION_LAB.slug) {
      return apiError(404, "COURSE_NOT_FOUND", "Lab not found.");
    }
    if (!(await hasCourseOnePass(wallet, dependencies))) {
      return apiError(
        403,
        "COURSE_LOCKED",
        "An approved Solana Foundations PASS is required.",
      );
    }
    return apiJson(SOLANA_TRANSACTION_LAB);
  });
}
