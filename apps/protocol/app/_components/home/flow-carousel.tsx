"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * How it works steps. On wide screens all steps show in one centered row; on narrow screens
 * the list becomes a swipeable carousel, and the dots show and jump to the current step.
 */
export function FlowCarousel({ labels, children }: { labels: string[]; children: ReactNode }) {
  const listRef = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const onScroll = () => {
      const items = Array.from(list.children) as HTMLElement[];
      const left = list.scrollLeft;
      let nearest = 0;
      let best = Number.POSITIVE_INFINITY;
      items.forEach((item, index) => {
        const distance = Math.abs(item.offsetLeft - list.offsetLeft - left);
        if (distance < best) {
          best = distance;
          nearest = index;
        }
      });
      setActive(nearest);
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    return () => list.removeEventListener("scroll", onScroll);
  }, []);

  function goTo(index: number) {
    const list = listRef.current;
    const item = list?.children[index] as HTMLElement | undefined;
    if (!list || !item) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({
      left: item.offsetLeft - list.offsetLeft,
      behavior: reduce ? "auto" : "smooth",
    });
  }

  return (
    <div className="flow-wrap">
      <ol ref={listRef} className="flow-diagram">
        {children}
      </ol>
      <fieldset className="flow-dots">
        <legend className="sr-only">Choose a step</legend>
        {labels.map((label, index) => (
          <button
            key={label}
            type="button"
            className="flow-dot"
            aria-label={`Step ${index + 1}: ${label}`}
            aria-current={index === active ? "step" : undefined}
            onClick={() => goTo(index)}
          />
        ))}
      </fieldset>
    </div>
  );
}
