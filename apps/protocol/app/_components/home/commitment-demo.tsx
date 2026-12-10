"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookIcon, CheckIcon, LockIcon, RefreshIcon, UnlockIcon } from "../icons";

const LESSONS = 4;

const FRAMES = [
  { id: "locked", label: "Locked" },
  { id: "learning", label: "Learning" },
  { id: "passed", label: "Passed" },
  { id: "refunded", label: "Refunded" },
] as const;

/** Every moment of the demo. Learning fills one lesson per tick. `ms` is how long a tick stays. */
const TICKS: readonly { frame: number; lessons: number; ms: number }[] = [
  { frame: 0, lessons: 0, ms: 1400 },
  { frame: 1, lessons: 0, ms: 400 },
  { frame: 1, lessons: 1, ms: 450 },
  { frame: 1, lessons: 2, ms: 450 },
  { frame: 1, lessons: 3, ms: 450 },
  { frame: 1, lessons: 4, ms: 700 },
  { frame: 2, lessons: LESSONS, ms: 1600 },
  { frame: 3, lessons: LESSONS, ms: 0 },
];

const LAST = TICKS.length - 1;

function firstTick(frame: number): number {
  return TICKS.findIndex((tick) => tick.frame === frame);
}

function lastTick(frame: number): number {
  return TICKS.findLastIndex((tick) => tick.frame === frame);
}

/**
 * Home hero asset A1: one learner's deposit moving through its lifecycle.
 * Plays once, rests on "Refunded", can be replayed or stepped, and is static under reduced motion.
 */
export function CommitmentDemo() {
  const [tick, setTick] = useState(LAST);
  const timer = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  /** Plays ticks `from` through `to`, then rests on `to`. */
  const run = useCallback(
    (from: number, to: number) => {
      stop();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setTick(to);
        return;
      }
      const advance = (index: number) => {
        setTick(index);
        if (index >= to) return;
        timer.current = window.setTimeout(() => advance(index + 1), TICKS[index].ms);
      };
      advance(from);
    },
    [stop],
  );

  const play = useCallback(() => run(0, LAST), [run]);

  useEffect(() => {
    play();
    return stop;
  }, [play, stop]);

  const frame = TICKS[tick].frame;
  const lessonsDone = TICKS[tick].lessons;
  const progress = (lessonsDone / LESSONS) * 100;
  const current = FRAMES[frame].id;

  return (
    <figure className="demo-card" aria-label="Example commitment, from deposit to refund">
      <div className="demo-head">
        <span className="demo-course">
          <span className="icon-chip tint-sky" aria-hidden="true">
            <BookIcon />
          </span>
          <span className="demo-course-text">
            <span className="demo-title">Solana Foundations</span>
            <span className="meta">14 days · 2 tries</span>
          </span>
        </span>
        <button
          type="button"
          className="icon-btn"
          onClick={play}
          aria-label="Replay the example"
          title="Replay"
        >
          <RefreshIcon />
        </button>
      </div>

      <div className="demo-seal" data-open={current === "refunded" || undefined}>
        {current === "refunded" ? <UnlockIcon /> : <LockIcon />}
        <span className="mono">20.00 Test USDC</span>
        <span>{current === "refunded" ? "back in wallet" : "locked"}</span>
      </div>

      <div className="demo-progress">
        <span className="meta">Lessons</span>
        <span className="demo-bar" aria-hidden="true">
          <span className="demo-bar-fill" style={{ width: `${progress}%` }} />
        </span>
        <span className="meta mono">{`${lessonsDone}/${LESSONS}`}</span>
      </div>

      <div className="demo-result" data-show={frame >= 2 || undefined}>
        <span className="tag tag-ok">
          <CheckIcon />
          Pass
        </span>
        <span className="meta">Reviewed before the deadline</span>
      </div>

      <figcaption className="demo-steps">
        <ol aria-label="Lifecycle steps">
          {FRAMES.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                className="demo-step"
                aria-current={index === frame ? "step" : undefined}
                data-done={index < frame || undefined}
                onClick={() => run(firstTick(index), lastTick(index))}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}
