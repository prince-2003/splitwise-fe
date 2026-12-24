import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useAppStore } from "@/store";
import { haptic } from "@/components/haptics";
import { Icon } from "@/components/Icon";
import { SHEET_SPRING } from "@/components/motion";
import {
  BLOCKED_TARGET,
  HOLD_OFFSET,
  MIN_SPINNER_MS,
  PULL_THRESHOLD,
  classifyMove,
  isThresholdReached,
  pullOffset,
  shouldStartPull,
} from "@/app/shell/pullToRefreshLogic";

const BADGE_SIZE = 40;

function isHorizontallyScrollable(start: Element | null): boolean {
  for (let el = start; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    const ox = window.getComputedStyle(el).overflowX;
    if (ox === "auto" || ox === "scroll") return true;
  }
  return false;
}

function pageScrollTop(): number {
  return window.scrollY || document.documentElement.scrollTop || 0;
}

type Phase = "idle" | "pulling" | "ready" | "refreshing";

interface PullToRefreshProps {
  onRefresh: () => void | Promise<void>;
  disabled?: boolean;
}

/**
 * Touch-only pull-to-refresh for the window scroller. Replaces the browser's
 * native gesture (disabled via overscroll-behavior in index.css) so a refresh
 * re-fetches data instead of reloading the page.
 */
export function PullToRefresh({ onRefresh, disabled = false }: PullToRefreshProps) {
  const reduceMotion = useReducedMotion();
  const reduceRef = useRef(reduceMotion);
  const onRefreshRef = useRef(onRefresh);
  const disabledRef = useRef(disabled);
  useEffect(() => {
    reduceRef.current = reduceMotion;
    onRefreshRef.current = onRefresh;
    disabledRef.current = disabled;
  });

  const offset = useMotionValue(0);
  const y = useTransform(offset, (v) => v - BADGE_SIZE);
  const opacity = useTransform(offset, [0, 16, PULL_THRESHOLD], [0, 0.6, 1]);
  const arrowRotate = useTransform(offset, [0, PULL_THRESHOLD], [0, 180]);

  const [phase, setPhase] = useState<Phase>("idle");
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let tracking: "none" | "armed" | "pulling" = "none";
    let startX = 0;
    let startY = 0;
    let crossed = false;
    let refreshing = false;
    let currentPhase: Phase = "idle";
    let announceTimer: number | undefined;

    const setPhaseOnce = (p: Phase) => {
      if (currentPhase === p) return;
      currentPhase = p;
      setPhase(p);
    };

    const moveTo = (target: number, spring: boolean) => {
      if (reduceRef.current || !spring) {
        offset.stop();
        offset.set(target);
        return Promise.resolve();
      }
      return animate(offset, target, SHEET_SPRING).finished;
    };

    const reset = () => {
      tracking = "none";
      crossed = false;
    };

    const springBack = () => {
      setPhaseOnce("idle");
      void moveTo(0, true);
    };

    const onTouchStart = (e: TouchEvent) => {
      reset();
      const target = e.target instanceof Element ? e.target : null;
      const ok = shouldStartPull({
        scrollTop: pageScrollTop(),
        touchCount: e.touches.length,
        blockedTarget:
          disabledRef.current ||
          !!target?.closest(BLOCKED_TARGET) ||
          isHorizontallyScrollable(target),
        overlayOpen: !!document.querySelector('[role="dialog"], [role="alertdialog"]'),
        busy: refreshing,
      });
      if (!ok) return;
      tracking = "armed";
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (tracking === "none") return;
      if (e.touches.length !== 1 || pageScrollTop() > 0) {
        if (tracking === "pulling") springBack();
        reset();
        return;
      }
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (tracking === "armed") {
        const decision = classifyMove(dx, dy);
        if (decision === "wait") return;
        if (decision === "cancel") {
          reset();
          return;
        }
        tracking = "pulling";
      }
      // Listeners stay passive so normal scrolling never waits on JS; the
      // browser's own pull-to-refresh is already off via overscroll-behavior.
      const next = pullOffset(dy);
      offset.stop();
      offset.set(next);
      const reached = isThresholdReached(next);
      if (reached && !crossed) haptic("tap");
      crossed = reached;
      setPhaseOnce(reached ? "ready" : "pulling");
    };

    const announce = (text: string) => {
      setAnnouncement(text);
      window.clearTimeout(announceTimer);
      announceTimer = window.setTimeout(() => setAnnouncement(""), 2500);
    };

    const runRefresh = async () => {
      refreshing = true;
      setPhaseOnce("refreshing");
      announce("Refreshing…");
      void moveTo(HOLD_OFFSET, true);
      const minDelay = new Promise<void>((r) => window.setTimeout(r, MIN_SPINNER_MS));
      try {
        await Promise.all([Promise.resolve(onRefreshRef.current()), minDelay]);
      } catch {
        // Failures surface through the app's own sync error state.
        await minDelay;
      }
      announce("Up to date");
      refreshing = false;
      springBack();
    };

    const onTouchEnd = () => {
      const wasPulling = tracking === "pulling";
      const reached = crossed;
      reset();
      if (!wasPulling) return;
      if (!reached) {
        springBack();
        return;
      }
      if (!navigator.onLine) {
        useAppStore.getState().pushToast("You're offline. Showing saved data", "info");
        springBack();
        return;
      }
      void runRefresh();
    };

    const onTouchCancel = () => {
      const wasPulling = tracking === "pulling";
      reset();
      if (wasPulling) springBack();
    };

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchCancel);
      window.clearTimeout(announceTimer);
    };
  }, [offset]);

  const spinning = phase === "refreshing";

  return (
    <>
      <div role="status" className="sr-only">
        {announcement}
      </div>
      <motion.div
        aria-hidden="true"
        style={{
          y,
          opacity,
          top: "calc(env(safe-area-inset-top, 0px) + 8px)",
          width: BADGE_SIZE,
          height: BADGE_SIZE,
        }}
        className="md:hidden fixed left-1/2 -ml-5 z-40 pointer-events-none rounded-full bg-light-surface-card border border-warm-stone shadow-md flex items-center justify-center text-obsidian will-change-transform"
      >
        {spinning ? (
          <Icon name="refresh" size={20} className="motion-safe:animate-spin" />
        ) : (
          <motion.span
            className="inline-flex"
            style={reduceMotion ? undefined : { rotate: arrowRotate }}
          >
            <Icon
              name={reduceMotion && phase === "ready" ? "refresh" : "arrow_downward"}
              size={20}
              className={phase === "ready" ? "" : "text-light-on-surface-muted"}
            />
          </motion.span>
        )}
      </motion.div>
    </>
  );
}
