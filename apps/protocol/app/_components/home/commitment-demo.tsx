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

const FRAME_MS = 1600;

/**
 * Home hero asset A1: one learner's deposit moving through its lifecycle.
 * Plays once, rests on "Refunded", can be replayed or stepped, and is static under reduced motion.
 */
export function CommitmentDemo() {
  const [frame, setFrame] = useState(FRAMES.length - 1);
  const timer = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
  }, []);

  const play = useCallback(() => {
    stop();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFrame(FRAMES.length - 1);
      return;
    }
    setFrame(0);
    timer.current = window.setInterval(() => {
      setFrame((current) => {
        if (current >= FRAMES.length - 1) {
          stop();
          return current;
        }
        return current + 1;
      });
    }, FRAME_MS);
  }, [stop]);

  useEffect(() => {
    play();
    return stop;
  }, [play, stop]);

  const current = FRAMES[frame].id;
  const lessonsDone = frame === 0 ? 0 : frame === 1 ? 2 : LESSONS;
  const progress = (lessonsDone / LESSONS) * 100;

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
                onClick={() => {
                  stop();
                  setFrame(index);
                }}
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
