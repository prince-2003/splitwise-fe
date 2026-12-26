import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAppStore } from "@/store";
import type { ToastMessage } from "@/domain/types";
import { Icon } from "@/components/Icon";
import { SHEET_SPRING } from "@/components/motion";

/** Errors need time to read (and often an action); confirmations don't. */
export const TOAST_DURATION_MS = { error: 8000, info: 5000, success: 4000 } as const;

function durationFor(type: ToastMessage["type"]): number {
  return TOAST_DURATION_MS[type ?? "success"];
}

/** Cards visible in the stack, counting the front one. */
const STACK_DEPTH = 3;

interface ToastItemProps {
  toast: ToastMessage;
  /** 0 is the newest, in front. */
  depth: number;
  onDismiss: (id: string) => void;
}

/**
 * One toast. Its timer pauses while the pointer is over it or focus is inside
 * it, so the message can't vanish while someone is reading or acting on it.
 */
function ToastItem({ toast: t, depth, onDismiss }: ToastItemProps) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(durationFor(t.type));
  const hoverRef = useRef(false);
  const focusRef = useRef(false);

  useEffect(() => {
    if (paused) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(() => onDismiss(t.id), remainingRef.current);
    return () => {
      window.clearTimeout(timer);
      remainingRef.current = Math.max(
        1000,
        remainingRef.current - (Date.now() - startedAt)
      );
    };
  }, [paused, t.id, onDismiss]);

  const sync = () => setPaused(hoverRef.current || focusRef.current);

  const front = depth === 0;
  // Behind the front card only its edge should show.
  const hidden = front ? "" : "opacity-0";

  const dotClass =
    t.type === "error"
      ? "bg-coral"
      : t.type === "info"
        ? "bg-light-outline-strong"
        : "bg-emerald";

  return (
    <motion.div
      inert={!front}
      transition={SHEET_SPRING}
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: depth < STACK_DEPTH ? 1 : 0, y: depth * 8, scale: 1 - depth * 0.05 }}
      exit={{ opacity: 0, x: 40 }}
      style={{ zIndex: STACK_DEPTH - depth }}
      drag={front ? "x" : false}
      dragConstraints={{ left: -120, right: 200 }}
      dragElastic={0.3}
      onDragEnd={(_, info) => {
        if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 400) {
          onDismiss(t.id);
        }
      }}
      onPointerEnter={() => {
        hoverRef.current = true;
        sync();
      }}
      onPointerLeave={() => {
        hoverRef.current = false;
        sync();
      }}
      onFocus={() => {
        focusRef.current = true;
        sync();
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        focusRef.current = false;
        sync();
      }}
      className="col-start-1 row-start-1 origin-bottom relative overflow-hidden pointer-events-auto w-full bg-obsidian text-on-obsidian rounded-2xl md:rounded-full px-4 py-2 border border-obsidian-inset shadow-(--shadow-overlay) will-change-transform flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing touch-pan-y"
    >
      <span className={`flex items-center gap-2.5 min-w-0 ${hidden}`}>
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
          aria-hidden="true"
        />
        {/* Announced through the persistent live regions below, not here. */}
        <span
          aria-hidden="true"
          className="text-label-sm font-semibold leading-snug text-on-obsidian"
        >
          {t.message}
        </span>
      </span>
      <button
        type="button"
        onClick={() => onDismiss(t.id)}
        aria-label={`Dismiss notification: ${t.message}`}
        style={front ? undefined : { opacity: 0 }}
        className="relative min-w-tap min-h-tap flex items-center justify-center rounded-full text-warm-stone hover:text-on-obsidian focus-visible:outline-on-obsidian -mr-2 shrink-0 cursor-pointer transition-colors"
      >
        <Icon name="close" size={14} />
      </button>
      <span
        aria-hidden="true"
        className={`splitr-drain absolute left-5 right-5 bottom-0 h-0.5 rounded-full ${dotClass} ${hidden}`}
        style={{
          animationDuration: `${durationFor(t.type)}ms`,
          animationPlayState: paused ? "paused" : "running",
        }}
      />
    </motion.div>
  );
}

/**
 * Floating obsidian notification stack anchored below the top bar on mobile
 * and at the bottom-right corner on desktop viewports.
 *
 * Screen readers are served by two live regions that exist for the whole
 * session (a region inserted together with its content is often not
 * announced): polite for confirmations/info, assertive for errors.
 */
export function ToastStack() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  const errors = toasts.filter((t) => t.type === "error");
  const others = toasts.filter((t) => t.type !== "error");

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="false">
        {others.map((t) => (
          <p key={t.id}>{t.message}</p>
        ))}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="false">
        {errors.map((t) => (
          <p key={t.id}>{t.message}</p>
        ))}
      </div>

      <div className="fixed top-[calc(4rem+env(safe-area-inset-top))] right-4 left-4 md:top-auto md:bottom-6 md:right-6 md:left-auto z-[60] grid md:w-96 pointer-events-none max-w-sm ml-auto">
        <AnimatePresence initial={false}>
          {toasts.map((t, i) => (
            <ToastItem key={t.id} toast={t} depth={toasts.length - 1 - i} onDismiss={dismissToast} />
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
