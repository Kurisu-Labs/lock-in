"use client";

import { useEffect, useState } from "react";

const WORDS = ["cohorts", "bootcamps", "self-paced courses", "cohorts"] as const;
const TYPE_MS = 70;
const HOLD_MS = 1100;

/** Home hero asset A2: types each use case once and ends on the first. No loop. */
export function TypedWord() {
  const [text, setText] = useState<string>(WORDS[0]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    const timers: number[] = [];
    let delay = HOLD_MS;
    for (const word of WORDS.slice(1)) {
      for (let i = 0; i <= word.length; i += 1) {
        const slice = word.slice(0, i);
        timers.push(
          window.setTimeout(() => {
            if (!cancelled) setText(slice);
          }, delay),
        );
        delay += TYPE_MS;
      }
      delay += HOLD_MS;
    }
    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);

  return (
    <span className="typed-word" aria-hidden="true">
      {text}
      <span className="typed-caret" />
    </span>
  );
}
