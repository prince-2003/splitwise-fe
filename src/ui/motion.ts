import type { Transition } from "motion/react";

/**
 * Centralized Tactile Precision Fintech motion presets.
 * Every transition is tuned to be fast, weighted, and immediately interruptible.
 */
export const SNAPPY_SPRING: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 36,
  mass: 0.8,
};

export const SHEET_SPRING: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 34,
  mass: 0.9,
};

export const LIST_SPRING: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 34,
  mass: 0.85,
};

export const EASE_TACTILE: [number, number, number, number] = [0.2, 0, 0, 1];

export const FADE_TRANSITION: Transition = {
  duration: 0.2,
  ease: EASE_TACTILE,
};

export const MICRO_PRESS = {
  scale: 0.975,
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
