"use client";

import { PublicKey, SYSVAR_CLOCK_PUBKEY } from "@solana/web3.js";
import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  apiCreateChallenge,
  apiCreateSession,
  apiDeleteSession,
  apiGetCourse,
  apiGetLearningPath,
  apiGetMyCommitment,
  apiSubmitWork,
} from "../../lib/client/api";
import {
  buildAppealTransaction,
  buildCancelTimedOutTransaction,
  buildClaimBonusTransaction,
  buildExtendSelfPacedTransaction,
  buildFixedRewardSettlementTransaction,
  buildFinalizeBonusPoolTransaction,
  buildHybridPaymentSettlementTransaction,
  buildFinalizeUnappealedFailTransaction,
  buildOpenCommitmentTransaction,
  buildRequestWithdrawalTransaction,
  buildSettleCommitmentTransaction,
  createClientConnection,
} from "../../lib/client/escrow";
import {
  connectPhantomWallet,
  extractWalletErrorMessage,
  sendAndConfirmWithPhantom,
  signUtf8MessageWithPhantom,
  subscribePhantomAccountChange,
} from "../../lib/client/phantom";
import { WalletSessionRequests } from "../../lib/client/wallet-session-requests";
import {
  type LearningPathAccessState,
  deriveLearningPathAccessFromScenario,
  mapLearningPathApiResponse,
} from "../../lib/learning-path";
import {
  COURSE_DATA,
  MOCK_WALLET_ADDRESS,
  SUBMISSION_FIXTURES,
  type ApiError,
  type Cohort,
  type Course,
  type ScenarioDefinition,
  type ScenarioId,
  type SubmissionMockMode,
  type SubmissionReceipt,
  canClaimLateReviewRefund,
  getScenario,
  isFinalOrSettled,
} from "../../lib/policy";

export type GlobalModalType = "connect" | "withdraw" | "appeal" | null;
export type AppMode = "mock" | "live";

export type SubmitWorkResult =
  | { ok: true; receipt: SubmissionReceipt; replayed: boolean }
  | { ok: false; code?: ApiError["code"]; message: string };

interface MockContextValue {
  mode: AppMode;
  course: Course | null;
  courseLoading: boolean;
  scenarioId: ScenarioId;
  scenario: ScenarioDefinition;
  learningPathAccess: LearningPathAccessState;
  learningPathLoading: boolean;
  sessionRevision: number;
  submissionMockMode: SubmissionMockMode;
  isLoading: boolean;
  isBusy: boolean;
  wrongNetwork: boolean;
  lockedJustNow: boolean;
  enrollmentPaused: boolean;
  completedModules: string[];
  lastReceipt: SubmissionReceipt | null;
  activeModal: GlobalModalType;
  actionError: string | null;
  txPhase: string | null;
  lastTxSignature: string | null;
  setScenarioId: (id: ScenarioId) => void;
  setSubmissionMockMode: (mode: SubmissionMockMode) => void;
  setWrongNetwork: (value: boolean) => void;
  setEnrollmentPaused: (value: boolean) => void;
  openModal: (modal: GlobalModalType) => void;
  closeModal: () => void;
  clearActionError: () => void;
  toggleModuleComplete: (moduleId: string) => void;
  simulateSignIn: () => void;
  simulateSignOut: () => void;
  simulateLock: (onComplete?: () => void) => void;
  extendSelfPacedDeadline: () => void;
  simulateWithdraw: () => void;
  simulateAppeal: () => void;
  simulateFinalizeUnappealed: () => void;
  simulateClaimSettlement: () => void;
  settleHybridPayment: () => void;
  settleFixedReward: () => void;
  simulateFinalizeBonusPool: () => void;
  simulateClaimBonus: () => void;
  simulateTimeoutRefund: () => void;
  simulateRetrySync: () => void;
  refreshLearningPath: () => void;
  setLastReceipt: (receipt: SubmissionReceipt | null) => void;
  submitWork: (params: {
    idempotencyKey: string;
    answers: { questionId: string; optionId: string }[];
    artifactUrl?: string;
  }) => Promise<SubmitWorkResult>;
}

const APP_MODE: AppMode =
  process.env.NEXT_PUBLIC_LOCKIN_MODE === "live" ? "live" : "mock";

const MockContext = createContext<MockContextValue | null>(null);

const LIVE_UNAUTHENTICATED_SCENARIO: ScenarioDefinition = {
  id: "unauthenticated",
  label: "401 Not signed in",
  group: "Auth & Errors",
  status: 401,
  error: { code: "UNAUTHENTICATED", message: "Sign in with your wallet." },
};

const LIVE_UNAUTHENTICATED_PATH = {
  kind: "unauthenticated",
  status: 401,
  message: "Sign in with your wallet.",
} satisfies LearningPathAccessState;

export function MockProvider({ children }: { children: ReactNode }) {
  const [course, setCourse] = useState<Course | null>(APP_MODE === "live" ? null : COURSE_DATA);
  const [courseLoading, setCourseLoading] = useState(APP_MODE === "live");
  const [scenarioId, setScenarioIdState] = useState<ScenarioId>(
    APP_MODE === "live" ? "unauthenticated" : "eligible",
  );
  const [liveScenario, setLiveScenario] = useState<ScenarioDefinition>(
    LIVE_UNAUTHENTICATED_SCENARIO,
  );
  const [liveLearningPath, setLiveLearningPath] = useState<LearningPathAccessState>(
    LIVE_UNAUTHENTICATED_PATH,
  );
  const [learningPathLoading, setLearningPathLoading] = useState(APP_MODE === "live");
  const [sessionRevision, setSessionRevision] = useState(0);
  const [submissionMockMode, setSubmissionMockMode] = useState<SubmissionMockMode>("accepted");
  const [isLoading, setIsLoading] = useState(APP_MODE === "live");
  const [isBusy, setIsBusy] = useState(false);
  const [wrongNetwork, setWrongNetwork] = useState(false);
  const [lockedJustNow, setLockedJustNow] = useState(false);
  const [enrollmentPaused, setEnrollmentPaused] = useState(APP_MODE === "live" || COURSE_DATA.cohort.enrollmentPaused);
  const [completedModules, setCompletedModules] = useState<string[]>([]);
  const [lastReceipt, setLastReceipt] = useState<SubmissionReceipt | null>(null);
  const [activeModal, setActiveModal] = useState<GlobalModalType>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [txPhase, setTxPhase] = useState<string | null>(null);
  const [lastTxSignature, setLastTxSignature] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const liveRequestIdRef = useRef(0);
  const activeLiveWalletRef = useRef<string | null>(null);
  const liveCourseRef = useRef<Course | null>(null);
  const liveCourseRequestIdRef = useRef(0);
  const [walletSessionRequests] = useState(() => new WalletSessionRequests());

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((item) => item !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  const refreshLiveState = useCallback(async () => {
    if (APP_MODE !== "live") return;
    const requestId = ++liveRequestIdRef.current;
    const canReadSession = walletSessionRequests.canRefresh();
    const courseRequestId = ++liveCourseRequestIdRef.current;
    setIsLoading(true);
    setCourseLoading(true);
    setLearningPathLoading(canReadSession);
    const refreshCourse = async () => {
      const result = await apiGetCourse();
      if (courseRequestId !== liveCourseRequestIdRef.current) return;
      const nextCourse = result.ok ? result.data : null;
      liveCourseRef.current = nextCourse;
      setCourse(nextCourse);
      setEnrollmentPaused(nextCourse?.cohort.enrollmentPaused ?? true);
      setCourseLoading(false);
    };
    try {
      const [, commitmentRes, learningPathRes] = await Promise.all([
        refreshCourse(),
        canReadSession ? apiGetMyCommitment() : null,
        canReadSession ? apiGetLearningPath() : null,
      ]);

      if (requestId !== liveRequestIdRef.current) return;

      if (!commitmentRes || !learningPathRes) return;

      if (commitmentRes.ok) {
        activeLiveWalletRef.current = commitmentRes.data.wallet;
        setLiveScenario({
          id: commitmentRes.data.commitment ? "active" : "eligible",
          label: "Live Devnet",
          group: "Active",
          status: commitmentRes.status,
          data: commitmentRes.data,
        });
      } else if (commitmentRes.status === 401) {
        activeLiveWalletRef.current = null;
        setLiveScenario(LIVE_UNAUTHENTICATED_SCENARIO);
      } else {
        setLiveScenario({
          id: "chainUnavailable",
          label: `${commitmentRes.status} Error`,
          group: "Auth & Errors",
          status: commitmentRes.status,
          error: commitmentRes.error,
        });
      }

      setLiveLearningPath(mapLearningPathApiResponse(learningPathRes));
      setSessionRevision((prev) => prev + 1);
    } finally {
      if (requestId === liveRequestIdRef.current) {
        setIsLoading(false);
        setLearningPathLoading(false);
      }
    }
  }, [walletSessionRequests]);

  const invalidateLiveWallet = useCallback(
    (message: string) => {
      const revocation = walletSessionRequests.invalidate(apiDeleteSession);
      liveRequestIdRef.current += 1;
      activeLiveWalletRef.current = null;
      setIsLoading(false);
      setLearningPathLoading(false);
      setLockedJustNow(false);
      setWrongNetwork(false);
      setCompletedModules([]);
      setLastReceipt(null);
      setLastTxSignature(null);
      setLiveScenario(LIVE_UNAUTHENTICATED_SCENARIO);
      setLiveLearningPath({ ...LIVE_UNAUTHENTICATED_PATH, message });
      setSessionRevision((prev) => prev + 1);
      return revocation;
    },
    [walletSessionRequests],
  );

  useEffect(() => {
    if (APP_MODE === "live") {
      const unsubscribePhantom = subscribePhantomAccountChange((nextWallet) => {
        const currentWallet = activeLiveWalletRef.current;
        if (nextWallet && nextWallet === currentWallet) return;
        void invalidateLiveWallet(
          nextWallet
            ? "Active wallet changed in Phantom. Sign in with the new wallet to verify access."
            : "Wallet disconnected. Sign in with your wallet to verify access.",
        );
      });
      void refreshLiveState();

      return () => {
        unsubscribePhantom();
        clearTimers();
      };
    }
    return () => clearTimers();
  }, [clearTimers, invalidateLiveWallet, refreshLiveState]);

  const setScenarioId = useCallback(
    (id: ScenarioId) => {
      clearTimers();
      setIsLoading(false);
      setIsBusy(false);
      setLockedJustNow(false);
      setLastReceipt(null);
      setActionError(null);
      setTxPhase(null);
      setScenarioIdState(id);
    },
    [clearTimers],
  );

  const toggleModuleComplete = useCallback((moduleId: string) => {
    setCompletedModules((prev) =>
      prev.includes(moduleId) ? prev.filter((id) => id !== moduleId) : [...prev, moduleId],
    );
  }, []);

  const clearActionError = useCallback(() => setActionError(null), []);

  const openModal = useCallback((modal: GlobalModalType) => {
    setActionError(null);
    setTxPhase(null);
    setActiveModal(modal);
  }, []);

  const closeModal = useCallback(() => {
    setActionError(null);
    setTxPhase(null);
    setActiveModal(null);
  }, []);

  const scenario = APP_MODE === "live" ? liveScenario : getScenario(scenarioId);
  const learningPathAccess = useMemo(
    () =>
      APP_MODE === "live"
        ? liveLearningPath
        : deriveLearningPathAccessFromScenario(scenario),
    [liveLearningPath, scenario],
  );

  const simulateSignIn = useCallback(() => {
    setActionError(null);
    if (APP_MODE === "live") {
      void (async () => {
        setIsBusy(true);
        try {
          setTxPhase("Connecting Phantom...");
          const wallet = await connectPhantomWallet();
          const signInRevision = walletSessionRequests.revision;

          setTxPhase("Requesting sign-in challenge...");
          const challengeRes = await apiCreateChallenge(wallet);
          if (!challengeRes.ok) {
            throw new Error(challengeRes.error.message);
          }

          setTxPhase("Approve the sign-in message in Phantom...");
          const signature = await signUtf8MessageWithPhantom(challengeRes.data.message);

          setTxPhase("Verifying signature...");
          const sessionRes = await walletSessionRequests.signIn(signInRevision, () =>
            apiCreateSession(challengeRes.data.challengeId, signature),
          );
          if (!sessionRes || walletSessionRequests.revision !== signInRevision) return;
          if (!sessionRes.ok) {
            throw new Error(sessionRes.error.message);
          }

          activeLiveWalletRef.current = sessionRes.data.wallet;
          setWrongNetwork(false);
          setActiveModal(null);
          await refreshLiveState();
        } catch (error) {
          setActionError(extractWalletErrorMessage(error, "Could not sign in with Phantom."));
        } finally {
          setIsBusy(false);
          setTxPhase(null);
        }
      })();
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setWrongNetwork(false);
      setActiveModal(null);
      setScenarioIdState((prev) => (prev === "unauthenticated" ? "eligible" : prev));
    }, 320);
  }, [clearTimers, refreshLiveState, schedule, walletSessionRequests]);

  const simulateSignOut = useCallback(() => {
    setActionError(null);
    if (APP_MODE === "live") {
      void (async () => {
        setIsBusy(true);
        try {
          await invalidateLiveWallet(LIVE_UNAUTHENTICATED_PATH.message);
        } finally {
          setIsBusy(false);
        }
      })();
      return;
    }

    clearTimers();
    setLockedJustNow(false);
    setWrongNetwork(false);
    setScenarioIdState("unauthenticated");
  }, [clearTimers, invalidateLiveWallet]);

  const runLiveChainTx = useCallback(
    async (
      buildTx: (wallet: string, connection: ReturnType<typeof createClientConnection>, cohort: Cohort) => Promise<
        ReturnType<typeof buildRequestWithdrawalTransaction>
      >,
      onConfirmed?: () => void,
    ) => {
      const wallet = scenario.data?.wallet;
      if (!wallet) {
        setActionError("Sign in with Phantom before sending a transaction.");
        return;
      }
      const liveCourse = liveCourseRef.current;
      if (!liveCourse) {
        setActionError("Refresh the class policy before sending a transaction.");
        return;
      }

      setActionError(null);
      setIsBusy(true);
      try {
        setTxPhase("Preparing Devnet transaction...");
        const connection = createClientConnection();
        const tx = await buildTx(wallet, connection, liveCourse.cohort);

        setTxPhase("Confirm transaction in Phantom...");
        const signature = await sendAndConfirmWithPhantom(
          connection,
          tx,
          new PublicKey(wallet),
        );
        setLastTxSignature(signature);

        setTxPhase("Syncing confirmed Devnet state...");
        await refreshLiveState();
        onConfirmed?.();
      } catch (error) {
        setActionError(
          extractWalletErrorMessage(error, "Transaction could not be completed on Devnet."),
        );
      } finally {
        setIsBusy(false);
        setTxPhase(null);
      }
    },
    [refreshLiveState, scenario.data?.wallet],
  );

  const simulateLock = useCallback(
    (onComplete?: () => void) => {
      if (APP_MODE === "live") {
        void runLiveChainTx(
          (wallet, connection, cohort) => buildOpenCommitmentTransaction(connection, cohort, wallet),
          () => {
            setLockedJustNow(true);
            onComplete?.();
          },
        );
        return;
      }

      clearTimers();
      setIsBusy(true);
      schedule(() => {
        setIsBusy(false);
        setScenarioIdState("active");
        setLockedJustNow(true);
        onComplete?.();
      }, 420);
    },
    [clearTimers, runLiveChainTx, schedule],
  );

  const simulateWithdraw = useCallback(() => {
    if (APP_MODE === "live") {
      void runLiveChainTx(
        async (wallet, _connection, cohort) => buildRequestWithdrawalTransaction(cohort, wallet),
        () => setActiveModal(null),
      );
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setActiveModal(null);
      setScenarioIdState("withdrawn");
    }, 360);
  }, [clearTimers, runLiveChainTx, schedule]);

  const extendSelfPacedDeadline = useCallback(() => {
    if (APP_MODE !== "live") return;
    void runLiveChainTx(async (wallet, _connection, cohort) => buildExtendSelfPacedTransaction(cohort, wallet));
  }, [runLiveChainTx]);

  const simulateAppeal = useCallback(() => {
    if (APP_MODE === "live") {
      void runLiveChainTx(
        async (wallet, _connection, cohort) => buildAppealTransaction(cohort, wallet),
        () => setActiveModal(null),
      );
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setActiveModal(null);
      setScenarioIdState("appealed");
    }, 360);
  }, [clearTimers, runLiveChainTx, schedule]);

  const simulateFinalizeUnappealed = useCallback(() => {
    if (APP_MODE === "live") {
      void runLiveChainTx(async (wallet, _connection, cohort) =>
        buildFinalizeUnappealedFailTransaction(cohort, wallet),
      );
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setScenarioIdState("finalFail");
    }, 360);
  }, [clearTimers, runLiveChainTx, schedule]);

  const simulateClaimSettlement = useCallback(() => {
    if (APP_MODE === "live") {
      const commitment = scenario.data?.commitment ?? null;
      const finalized = commitment && isFinalOrSettled(commitment) ? commitment : null;
      const slashAmount = finalized ? BigInt(finalized.funds.slash) : BigInt(0);
      void runLiveChainTx(async (wallet, _connection, cohort) =>
        buildSettleCommitmentTransaction(cohort, wallet, slashAmount, wallet),
      );
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setScenarioIdState((prev) => {
        if (prev === "finalFail") return "settledFail";
        if (prev === "reviewTimedOut") return "settledPass";
        return "settledPass";
      });
    }, 400);
  }, [clearTimers, runLiveChainTx, scenario.data?.commitment, schedule]);

  const settleHybridPayment = useCallback(() => {
    if (APP_MODE !== "live") return;
    void runLiveChainTx(async (wallet, _connection, cohort) =>
      buildHybridPaymentSettlementTransaction(cohort, wallet, wallet),
    );
  }, [runLiveChainTx]);

  const settleFixedReward = useCallback(() => {
    if (APP_MODE !== "live") return;
    void runLiveChainTx(async (wallet, _connection, cohort) =>
      buildFixedRewardSettlementTransaction(cohort, wallet, wallet),
    );
  }, [runLiveChainTx]);

  const simulateFinalizeBonusPool = useCallback(() => {
    if (APP_MODE === "live") {
      void runLiveChainTx(async (wallet, _connection, cohort) =>
        buildFinalizeBonusPoolTransaction(cohort, wallet),
      );
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setScenarioIdState("settledPassBonusClaimable");
    }, 360);
  }, [clearTimers, runLiveChainTx, schedule]);

  const simulateClaimBonus = useCallback(() => {
    if (APP_MODE === "live") {
      void runLiveChainTx(async (wallet, _connection, cohort) =>
        buildClaimBonusTransaction(cohort, wallet, wallet),
      );
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setScenarioIdState("settledPassBonusClaimed");
    }, 360);
  }, [clearTimers, runLiveChainTx, schedule]);

  const simulateTimeoutRefund = useCallback(() => {
    if (APP_MODE === "live") {
      void runLiveChainTx(async (wallet, connection, cohort) => {
        const current = await apiGetMyCommitment();
        if (!current.ok) throw new Error(current.error.message);
        const commitment = current.data.commitment;
        if (current.data.wallet !== wallet || commitment?.cohortId !== cohort.cohortId) {
          throw new Error("Refresh your learning progress before requesting a refund.");
        }
        if (commitment.state !== "ACTIVE" && commitment.state !== "APPEALED") {
          await refreshLiveState();
          throw new Error("A review decision is already available. Check the current result.");
        }
        const clock = await connection.getAccountInfo(SYSVAR_CLOCK_PUBKEY, "confirmed");
        if (!clock || clock.data.length < 40) throw new Error("Could not check the Solana review deadline.");
        const chainNowMs = Number(new DataView(clock.data.buffer, clock.data.byteOffset).getBigInt64(32, true)) * 1000;
        if (!canClaimLateReviewRefund(commitment, chainNowMs)) {
          throw new Error("The review deadline has not passed. Check again after the deadline.");
        }
        return buildCancelTimedOutTransaction(cohort, wallet);
      });
      return;
    }

    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setScenarioIdState("reviewTimedOut");
    }, 360);
  }, [clearTimers, refreshLiveState, runLiveChainTx, schedule]);

  const simulateRetrySync = useCallback(() => {
    setActionError(null);
    if (APP_MODE === "live") {
      void refreshLiveState();
      return;
    }

    clearTimers();
    setIsLoading(true);
    schedule(() => {
      setIsLoading(false);
      setScenarioIdState((prev) => (prev === "chainUnavailable" ? "active" : prev));
      setSessionRevision((prev) => prev + 1);
    }, 380);
  }, [clearTimers, refreshLiveState, schedule]);

  const refreshLearningPath = useCallback(() => {
    simulateRetrySync();
  }, [simulateRetrySync]);

  const submitWork = useCallback(
    async (params: {
      idempotencyKey: string;
      answers: { questionId: string; optionId: string }[];
      artifactUrl?: string;
    }): Promise<SubmitWorkResult> => {
      if (APP_MODE === "live") {
        const res = await apiSubmitWork(params.idempotencyKey, {
          answers: params.answers,
          ...(params.artifactUrl ? { artifactUrl: params.artifactUrl } : {}),
        });
        if (!res.ok) {
          return { ok: false, code: res.error.code, message: res.error.message };
        }
        setLastReceipt(res.data);
        await refreshLiveState();
        return { ok: true, receipt: res.data, replayed: res.status === 200 };
      }

      return new Promise<SubmitWorkResult>((resolve) => {
        schedule(() => {
          if (submissionMockMode === "conflict") {
            const err = SUBMISSION_FIXTURES.conflict.response.body as ApiError;
            resolve({ ok: false, code: err.code, message: err.message });
            return;
          }
          if (submissionMockMode === "closed") {
            const err = SUBMISSION_FIXTURES.closed.response.body as ApiError;
            resolve({ ok: false, code: err.code, message: err.message });
            return;
          }
          if (submissionMockMode === "replay") {
            const receipt = SUBMISSION_FIXTURES.replay.response.body as SubmissionReceipt;
            setLastReceipt(receipt);
            resolve({ ok: true, receipt, replayed: true });
            return;
          }
          const receipt = SUBMISSION_FIXTURES.accepted.response.body as SubmissionReceipt;
          const nextReceipt: SubmissionReceipt = {
            ...receipt,
            attempt: (scenario.data?.commitment?.submissionStatus.attemptsUsed ?? 0) + 1,
          };
          setLastReceipt(nextReceipt);
          resolve({ ok: true, receipt: nextReceipt, replayed: false });
        }, 360);
      });
    },
    [refreshLiveState, scenario.data?.commitment?.submissionStatus.attemptsUsed, schedule, submissionMockMode],
  );

  return (
    <MockContext.Provider
      value={{
        mode: APP_MODE,
        course,
        courseLoading,
        scenarioId,
        scenario,
        learningPathAccess,
        learningPathLoading: APP_MODE === "live" ? learningPathLoading : isLoading,
        sessionRevision,
        submissionMockMode,
        isLoading,
        isBusy,
        wrongNetwork,
        lockedJustNow,
        enrollmentPaused,
        completedModules,
        lastReceipt,
        activeModal,
        actionError,
        txPhase,
        lastTxSignature,
        setScenarioId,
        setSubmissionMockMode,
        setWrongNetwork,
        setEnrollmentPaused,
        openModal,
        closeModal,
        clearActionError,
        toggleModuleComplete,
        simulateSignIn,
        simulateSignOut,
        simulateLock,
        extendSelfPacedDeadline,
        simulateWithdraw,
        simulateAppeal,
        simulateFinalizeUnappealed,
        simulateClaimSettlement,
        settleHybridPayment,
        settleFixedReward,
        simulateFinalizeBonusPool,
        simulateClaimBonus,
        simulateTimeoutRefund,
        simulateRetrySync,
        refreshLearningPath,
        setLastReceipt,
        submitWork,
      }}
    >
      {children}
    </MockContext.Provider>
  );
}

export function useMockApp(): MockContextValue {
  const ctx = useContext(MockContext);
  if (!ctx) {
    throw new Error("useMockApp must be used inside MockProvider");
  }
  return ctx;
}

export { MOCK_WALLET_ADDRESS };
