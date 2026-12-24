import { motion } from "motion/react";
import { SECTION_REVEAL_TRANSITION, staggerDelay } from "@/components/motion";

export function SkeletonLine({ className = "h-4 w-32" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-full bg-warm-stone/80 splitr-shimmer ${className}`.trim()}
    />
  );
}

export function SkeletonCard({
  className = "",
  index = 0,
}: {
  className?: string;
  index?: number;
}) {
  return (
    <motion.div
      aria-hidden="true"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        ...SECTION_REVEAL_TRANSITION,
        delay: staggerDelay(index, 0.035),
      }}
      className={`bg-light-surface-card border border-warm-stone rounded-xl p-4 sm:p-5 flex items-center justify-between gap-4 ${className}`.trim()}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-11 h-11 rounded-lg bg-light-surface-subtle splitr-shimmer shrink-0" />
        <div className="space-y-2 flex-1 min-w-0">
          <SkeletonLine className="h-4 w-36 max-w-full" />
          <SkeletonLine className="h-3 w-48 max-w-full bg-light-surface-subtle" />
        </div>
      </div>
      <div className="space-y-1.5 flex flex-col items-end shrink-0">
        <SkeletonLine className="h-4 w-16" />
        <SkeletonLine className="h-3 w-12 bg-light-surface-subtle" />
      </div>
    </motion.div>
  );
}

export function LedgerSkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading ledger"
      className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone overflow-hidden"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            ...SECTION_REVEAL_TRANSITION,
            delay: staggerDelay(idx, 0.03),
          }}
          className="p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-lg bg-light-surface-subtle splitr-shimmer shrink-0" />
            <div className="space-y-2 min-w-0 flex-1">
              <SkeletonLine className="h-4 w-40 max-w-full" />
              <SkeletonLine className="h-3 w-52 max-w-full bg-light-surface-subtle" />
            </div>
          </div>
          <div className="space-y-1.5 flex flex-col items-end shrink-0">
            <SkeletonLine className="h-4 w-16" />
            <SkeletonLine className="h-3 w-12 bg-light-surface-subtle" />
          </div>
        </motion.div>
      ))}
    </div>
  );
}
