"use client";

import { useEffect, useState } from "react";

const WORDS = ["cohorts", "bootcamps", "self-paced courses"] as const;
const TYPE_MS = 70;
const DELETE_MS = 40;
const HOLD_MS = 1800;
const SWAP_MS = 2600;

/**
 * Home hero asset A2: types each use case, holds it, deletes it, and moves to the next, on a loop.
 * Under reduced motion the words swap whole, with no typing. Pauses while the tab is hidden.
 */
export function TypedWord() {
  const [text, setText] = useState<string>(WORDS[0]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer = 0;
    let wordIndex = 0;
    let length: number = WORDS[0].length;
    let deleting = false;

    const schedule = (ms: number) => {
      timer = window.setTimeout(tick, ms);
    };

    function tick() {
      if (document.hidden) {
        schedule(500);
        return;
      }
      if (reduce) {
        wordIndex = (wordIndex + 1) % WORDS.length;
        setText(WORDS[wordIndex]);
        schedule(SWAP_MS);
        return;
      }
      const word = WORDS[wordIndex];
      if (!deleting && length === word.length) {
        deleting = true;
        schedule(DELETE_MS);
        return;
      }
      if (deleting) {
        length -= 1;
        setText(word.slice(0, length));
        if (length === 0) {
          deleting = false;
          wordIndex = (wordIndex + 1) % WORDS.length;
        }
        schedule(length === 0 ? 300 : DELETE_MS);
        return;
      }
      const next = WORDS[wordIndex];
      length += 1;
      setText(next.slice(0, length));
      schedule(length === next.length ? HOLD_MS : TYPE_MS);
    }

    schedule(reduce ? SWAP_MS : HOLD_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <span className="typed-word" aria-hidden="true">
      {text || " "}
      <span className="typed-caret" />
    </span>
  );
}
