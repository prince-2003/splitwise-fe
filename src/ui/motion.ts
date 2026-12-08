import { useEffect, useState } from "react";
import type { Transition } from "motion/react";

/**
 * Centralized Tactile Precision Fintech motion presets.
 * Every transition is tuned to be fast, weighted, and immediately interruptible.
 */
export const SNAPPY_SPRING: Transition = {
  duration: 0.16,
  ease: [0.25, 1, 0.5, 1],
};

export const SHEET_SPRING: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 34,
  mass: 0.9,
};

export const LIST_SPRING: Transition = {
  duration: 0.2,
  ease: [0.25, 1, 0.5, 1],
};

export const EASE_TACTILE: [number, number, number, number] = [0.2, 0, 0, 1];

export const FADE_TRANSITION: Transition = {
  duration: 0.2,
  ease: EASE_TACTILE,
};

export const STATUS_SWAP_TRANSITION: Transition = {
  duration: 0.14,
  ease: EASE_TACTILE,
};

export const SECTION_REVEAL_TRANSITION: Transition = {
  duration: 0.22,
  ease: EASE_TACTILE,
};

export const KINETIC_DOT_TRANSITION: Transition = {
  duration: 0.92,
  repeat: Infinity,
  ease: EASE_TACTILE,
};

/** Enter-only section/page transition: short fade with a small upward slide. */
export const VIEW_ENTER = {
  initial: { opacity: 0, y: 5 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.2, ease: EASE_TACTILE },
} as const;

/** Row removal: collapse height while fading, never blocking neighbours for long. */
export const ROW_EXIT = {
  opacity: 0,
  height: 0,
  marginTop: 0,
  marginBottom: 0,
  transition: { duration: 0.18, ease: EASE_TACTILE },
} as const;

/** `layout` on very long lists is costly; only opt in below this row count. */
export const MAX_LAYOUT_ROWS = 60;

export const MICRO_PRESS = {
  scale: 0.975,
  transition: { duration: 0.1, ease: EASE_TACTILE },
} as const;

export const CARD_TAP_SCALE = {
  scale: 0.985,
  transition: { duration: 0.1, ease: EASE_TACTILE },
} as const;

export const MAX_STAGGER_ITEMS = 6;

/**
 * Tightly capped list stagger so initial transitions feel crisp without delaying long lists.
 */
export function staggerDelay(
  index: number,
  stepSeconds = 0.022,
  maxItems = MAX_STAGGER_ITEMS
): number {
  return Math.min(Math.max(index, 0), maxItems) * stepSeconds;
}

/**
 * False during the list's first paint (rows stagger in), true afterwards, so
 * rows added later fade in on their own instead of waiting for a stagger slot.
 */
export function useListReady(active = true): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!active) return;
    const id = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(id);
  }, [active]);
  return ready;
}

/**
 * Motion props for a list row keyed by a stable id: first-load stagger (capped),
 * fade/slide for later additions, collapse on removal. `layout` is opt-in so
 * long lists skip the measuring cost.
 */
export function rowMotionProps(index: number, ready: boolean, layout: boolean) {
  const enter = { opacity: 0, y: 8 };
  return {
    initial: index < MAX_STAGGER_ITEMS || ready ? enter : (false as const),
    animate: { opacity: 1, y: 0 },
    exit: { ...ROW_EXIT, overflow: "hidden" as const },
    transition: ready
      ? LIST_SPRING
      : index < MAX_STAGGER_ITEMS
        ? { ...LIST_SPRING, delay: staggerDelay(index) }
        : { duration: 0 },
    ...(layout ? { layout: "position" as const } : {}),
  };
}
