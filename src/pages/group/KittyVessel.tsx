import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { formatINR } from "@/domain/ledger/format";

const WAVE = "M0 10 Q 25 2, 50 10 T 100 10 T 150 10 T 200 10 V 20 H 0 Z";

/** The kitty as a jar: the level is what is left of everything put in. */
export function KittyVessel({ remainingPaise, pct }: { remainingPaise: number; pct: number }) {
  const previous = useRef(remainingPaise);
  const [change, setChange] = useState<{ id: number; paise: number } | null>(null);

  useEffect(() => {
    const paise = remainingPaise - previous.current;
    previous.current = remainingPaise;
    if (paise === 0) return;
    setChange((c) => ({ id: (c?.id ?? 0) + 1, paise }));
    const id = window.setTimeout(() => setChange(null), 900);
    return () => window.clearTimeout(id);
  }, [remainingPaise]);

  return (
    <div className="relative w-20 h-24 shrink-0 rounded-2xl border-2 border-emerald/40 bg-light-surface-card overflow-hidden">
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ height: `${pct}%` }}
        transition={{ type: "spring", stiffness: 320, damping: 28, mass: 0.9 }}
        className="absolute bottom-0 inset-x-0"
      >
        <div key={change?.id} className={`h-full bg-emerald/25 ${change ? "splitr-slosh" : ""}`}>
          <svg className="splitr-wave-back absolute -top-3 left-0 h-3.5 text-emerald/20" viewBox="0 0 200 20" preserveAspectRatio="none">
            <path d={WAVE} fill="currentColor" />
          </svg>
          <svg className="splitr-wave-front absolute -top-2.5 left-0 h-3.5 text-emerald/25" viewBox="0 0 200 20" preserveAspectRatio="none">
            <path d={WAVE} fill="currentColor" />
          </svg>
        </div>
      </motion.div>

      <div className="relative h-full flex flex-col items-center justify-center text-center px-1">
        <span className="px-1.5 rounded-full bg-light-surface-card text-mono-sm font-bold text-light-on-surface">
          {pct}%
        </span>
      </div>

      <AnimatePresence>
        {change && (
          <motion.span
            key={change.id}
            aria-hidden="true"
            initial={{ opacity: 0, y: 0 }}
            animate={{ opacity: 1, y: change.paise > 0 ? -28 : 28 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: [0.25, 1, 0.5, 1] }}
            className={`pointer-events-none absolute inset-x-1 top-[calc(50%-10px)] text-center rounded-full text-label-sm font-bold ${
              change.paise > 0 ? "bg-emerald-tint text-on-emerald-tint" : "bg-coral-tint text-on-coral-tint"
            }`}
          >
            {change.paise > 0 ? "+" : "−"}
            {formatINR(Math.abs(change.paise) / 100)}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
