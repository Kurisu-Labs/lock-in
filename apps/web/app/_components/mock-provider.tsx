"use client";

import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  COURSE_DATA,
  MOCK_WALLET_ADDRESS,
  type ScenarioDefinition,
  type ScenarioId,
  type SubmissionMockMode,
  type SubmissionReceipt,
  getScenario,
} from "../../lib/policy";

export type GlobalModalType = "connect" | "withdraw" | "appeal" | null;
export type ThemeMode = "light" | "dark";

interface MockContextValue {
  scenarioId: ScenarioId;
  scenario: ScenarioDefinition;
  submissionMockMode: SubmissionMockMode;
  isLoading: boolean;
  isBusy: boolean;
  wrongNetwork: boolean;
  lockedJustNow: boolean;
  enrollmentPaused: boolean;
  completedModules: string[];
  lastReceipt: SubmissionReceipt | null;
  activeModal: GlobalModalType;
  theme: ThemeMode;
  setScenarioId: (id: ScenarioId) => void;
  setSubmissionMockMode: (mode: SubmissionMockMode) => void;
  setWrongNetwork: (value: boolean) => void;
  setEnrollmentPaused: (value: boolean) => void;
  openModal: (modal: GlobalModalType) => void;
  closeModal: () => void;
  toggleTheme: () => void;
  toggleModuleComplete: (moduleId: string) => void;
  simulateSignIn: () => void;
  simulateSignOut: () => void;
  simulateLock: (onComplete?: () => void) => void;
  simulateWithdraw: () => void;
  simulateAppeal: () => void;
  simulateClaimSettlement: () => void;
  simulateTimeoutRefund: () => void;
  simulateRetrySync: () => void;
  setLastReceipt: (receipt: SubmissionReceipt | null) => void;
}

const MockContext = createContext<MockContextValue | null>(null);

export function MockProvider({ children }: { children: ReactNode }) {
  const [scenarioId, setScenarioIdState] = useState<ScenarioId>("eligible");
  const [submissionMockMode, setSubmissionMockMode] = useState<SubmissionMockMode>("accepted");
  const [isLoading, setIsLoading] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [wrongNetwork, setWrongNetwork] = useState(false);
  const [lockedJustNow, setLockedJustNow] = useState(false);
  const [enrollmentPaused, setEnrollmentPaused] = useState(COURSE_DATA.cohort.enrollmentPaused);
  const [completedModules, setCompletedModules] = useState<string[]>([]);
  const [lastReceipt, setLastReceipt] = useState<SubmissionReceipt | null>(null);
  const [activeModal, setActiveModal] = useState<GlobalModalType>(null);
  const [theme, setTheme] = useState<ThemeMode>("light");

  const timersRef = useRef<number[]>([]);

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

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    setTheme(current === "dark" ? "dark" : "light");
    return () => clearTimers();
  }, [clearTimers]);

  const setScenarioId = useCallback(
    (id: ScenarioId) => {
      clearTimers();
      setIsLoading(false);
      setIsBusy(false);
      setLockedJustNow(false);
      setLastReceipt(null);
      setScenarioIdState(id);
    },
    [clearTimers],
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        window.localStorage.setItem("lockin_theme", next);
      } catch {
        // Ignore storage errors in restricted browsing contexts.
      }
      return next;
    });
  }, []);

  const toggleModuleComplete = useCallback((moduleId: string) => {
    setCompletedModules((prev) =>
      prev.includes(moduleId) ? prev.filter((id) => id !== moduleId) : [...prev, moduleId],
    );
  }, []);

  const openModal = useCallback((modal: GlobalModalType) => setActiveModal(modal), []);
  const closeModal = useCallback(() => setActiveModal(null), []);

  const simulateSignIn = useCallback(() => {
    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setWrongNetwork(false);
      setActiveModal(null);
      setScenarioIdState((prev) => (prev === "unauthenticated" ? "eligible" : prev));
    }, 320);
  }, [clearTimers, schedule]);

  const simulateSignOut = useCallback(() => {
    clearTimers();
    setLockedJustNow(false);
    setWrongNetwork(false);
    setScenarioIdState("unauthenticated");
  }, [clearTimers]);

  const simulateLock = useCallback(
    (onComplete?: () => void) => {
      clearTimers();
      setIsBusy(true);
      schedule(() => {
        setIsBusy(false);
        setScenarioIdState("active");
        setLockedJustNow(true);
        onComplete?.();
      }, 420);
    },
    [clearTimers, schedule],
  );

  const simulateWithdraw = useCallback(() => {
    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setActiveModal(null);
      setScenarioIdState("withdrawn");
    }, 360);
  }, [clearTimers, schedule]);

  const simulateAppeal = useCallback(() => {
    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setActiveModal(null);
      setScenarioIdState("appealed");
    }, 360);
  }, [clearTimers, schedule]);

  const simulateClaimSettlement = useCallback(() => {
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
  }, [clearTimers, schedule]);

  const simulateTimeoutRefund = useCallback(() => {
    clearTimers();
    setIsBusy(true);
    schedule(() => {
      setIsBusy(false);
      setScenarioIdState("reviewTimedOut");
    }, 360);
  }, [clearTimers, schedule]);

  const simulateRetrySync = useCallback(() => {
    clearTimers();
    setIsLoading(true);
    schedule(() => {
      setIsLoading(false);
      setScenarioIdState((prev) => (prev === "chainUnavailable" ? "active" : prev));
    }, 380);
  }, [clearTimers, schedule]);

  const scenario = getScenario(scenarioId);

  return (
    <MockContext.Provider
      value={{
        scenarioId,
        scenario,
        submissionMockMode,
        isLoading,
        isBusy,
        wrongNetwork,
        lockedJustNow,
        enrollmentPaused,
        completedModules,
        lastReceipt,
        activeModal,
        theme,
        setScenarioId,
        setSubmissionMockMode,
        setWrongNetwork,
        setEnrollmentPaused,
        openModal,
        closeModal,
        toggleTheme,
        toggleModuleComplete,
        simulateSignIn,
        simulateSignOut,
        simulateLock,
        simulateWithdraw,
        simulateAppeal,
        simulateClaimSettlement,
        simulateTimeoutRefund,
        simulateRetrySync,
        setLastReceipt,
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
