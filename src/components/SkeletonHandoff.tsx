import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FADE_TRANSITION } from "@/components/motion";

/** Cross-fades a skeleton into the content that replaces it. Content that needs no loading does not fade. */
export function SkeletonHandoff({
  loading,
  skeleton,
  children,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={loading ? "skeleton" : "content"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FADE_TRANSITION}
        >
          {loading ? skeleton : children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
