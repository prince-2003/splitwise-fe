export const PULL_RESISTANCE = 0.5;
export const PULL_MAX_OFFSET = 80;
export const PULL_THRESHOLD = 64;
/** Where the badge rests while the refresh promise is running. */
export const HOLD_OFFSET = 56;
export const MIN_SPINNER_MS = 400;
/** Finger travel before we decide whether the gesture is a pull. */
const DECIDE_DISTANCE = 8;

export const BLOCKED_TARGET = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="alertdialog"]';

/** Finger travel (px) to indicator offset (px), with resistance and a cap. */
export function pullOffset(distance: number): number {
  if (!(distance > 0)) return 0;
  return Math.min(distance * PULL_RESISTANCE, PULL_MAX_OFFSET);
}

export function isThresholdReached(offset: number): boolean {
  return offset >= PULL_THRESHOLD;
}

export interface StartContext {
  scrollTop: number;
  touchCount: number;
  blockedTarget: boolean;
  overlayOpen: boolean;
  busy: boolean;
}

/** A touch may begin a pull only from a fresh single touch at the very top. */
export function shouldStartPull(c: StartContext): boolean {
  return (
    c.touchCount === 1 &&
    c.scrollTop <= 0 &&
    !c.blockedTarget &&
    !c.overlayOpen &&
    !c.busy
  );
}

export type MoveDecision = "wait" | "pull" | "cancel";

/** Decide, once the finger has moved a little, whether this is a downward vertical drag. */
export function classifyMove(dx: number, dy: number): MoveDecision {
  if (Math.abs(dx) < DECIDE_DISTANCE && Math.abs(dy) < DECIDE_DISTANCE) return "wait";
  if (dy <= 0) return "cancel";
  if (Math.abs(dx) > Math.abs(dy) * 0.75) return "cancel";
  return "pull";
}

