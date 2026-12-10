import type { Commitment } from "../../lib/policy";
import { CheckIcon } from "./icons";

type StepState = "done" | "current" | "warning" | "upcoming";

interface TimelineStep {
  id: string;
  title: string;
  note: string;
  state: StepState;
}

/** Lifecycle stepper for My learning (DESIGN.md 9.4). The appeal step only appears when it applies. */
function buildSteps(commitment: Commitment): TimelineStep[] {
  const hadAppealWindow = commitment.appealClosesAt !== null;
  const submitted = commitment.submissionStatus.attemptsUsed > 0;
  const left = commitment.withdrawnAt !== null;

  const steps: TimelineStep[] = [
    { id: "locked", title: "Locked", note: "Deposit in escrow", state: "done" },
    { id: "learning", title: "Learning", note: "Lessons and submission", state: "upcoming" },
    { id: "review", title: "In review", note: "A reviewer decides", state: "upcoming" },
  ];
  if (hadAppealWindow) {
    steps.push({ id: "appeal", title: "Appeal", note: "Optional second review", state: "upcoming" });
  }
  steps.push(
    { id: "final", title: "Final", note: "Result is fixed", state: "upcoming" },
    { id: "settled", title: "Settled", note: "Funds moved", state: "upcoming" },
  );

  const set = (id: string, state: StepState, note?: string) => {
    const step = steps.find((item) => item.id === id);
    if (!step) return;
    step.state = state;
    if (note) step.note = note;
  };

  if (commitment.state === "ACTIVE") {
    if (left) {
      set("learning", "done", "You left early");
      set("review", "current", "Waiting for review");
    } else if (submitted && !commitment.submissionStatus.canSubmit) {
      set("learning", "done", "Work submitted");
      set("review", "current", "Waiting for review");
    } else {
      set("learning", "current", submitted ? "Retake open" : "Finish and submit");
    }
  } else if (commitment.state === "PROVISIONAL_FAIL") {
    set("learning", "done");
    set("review", "done", "Not passed yet");
    set("appeal", "warning", "You can appeal now");
  } else if (commitment.state === "APPEALED") {
    set("learning", "done");
    set("review", "done", "Not passed yet");
    set("appeal", "warning", "Second reviewer checking");
  } else {
    set("learning", "done");
    set("review", "done");
    set("appeal", "done");
    const outcome =
      commitment.outcome === "PASS" ? "Passed" : commitment.outcome === "FAIL" ? "Not passed" : "Cancelled";
    if (commitment.state === "FINAL") {
      set("final", "current", `${outcome}, claim ready`);
    } else {
      set("final", "done", outcome);
      set("settled", "done", "Funds moved");
    }
  }
  return steps;
}

const STATE_TEXT: Record<StepState, string> = {
  done: "done",
  current: "current step",
  warning: "needs your attention",
  upcoming: "not started",
};

export function CommitmentTimeline({ commitment }: { commitment: Commitment }) {
  const steps = buildSteps(commitment);
  return (
    <ol className="stepper commitment-timeline" aria-label="Commitment progress">
      {steps.map((step, index) => (
        <li
          key={step.id}
          className="step"
          data-state={step.state}
          aria-current={step.state === "current" || step.state === "warning" ? "step" : undefined}
        >
          <span className="step-mark" aria-hidden="true">
            {step.state === "done" ? <CheckIcon width={16} height={16} /> : index + 1}
          </span>
          <span className="step-text">
            <span className="step-title">
              {step.title}
              <span className="sr-only"> ({STATE_TEXT[step.state]})</span>
            </span>
            <span className="step-note">{step.note}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
