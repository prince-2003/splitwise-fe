export type HapticKind = "tap" | "success" | "warning" | "error";

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  success: [10, 50, 14],
  warning: [18, 60, 18],
  error: [24, 50, 24, 50, 24],
};

/**
 * Short vibration cue for user-initiated actions. A silent no-op where the
 * Vibration API is missing (iOS Safari), under reduced-motion, or when the
 * browser refuses (no user activation). Call only from user-driven handlers.
 */
export function haptic(kind: HapticKind): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
      return;
    }
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // Haptics are best-effort only.
  }
}
