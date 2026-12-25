import { motion } from "motion/react";
import { useAppStore } from "@/store";
import { SNAPPY_SPRING } from "@/components/motion";

interface SimplifySwitchProps {
  /**
   * "inline": quiet label + track, for section headers.
   * "row": full-width settings row with a one-line hint (option sheets).
   */
  variant?: "inline" | "row";
  className?: string;
}

/** The single "Simplify debts" switch (a global preference). */
export function SimplifySwitch({
  variant = "inline",
  className = "",
}: SimplifySwitchProps) {
  const simplifyDebts = useAppStore((s) => s.simplifyDebts);
  const toggleSimplifyDebts = useAppStore((s) => s.toggleSimplifyDebts);

  const track = (
    <span
      aria-hidden="true"
      className={`w-8 h-[18px] rounded-full p-0.5 shrink-0 transition-colors flex items-center justify-start ${
        simplifyDebts ? "bg-light-success" : "bg-light-outline-input"
      }`}
    >
      <motion.span
        initial={false}
        animate={{ x: simplifyDebts ? 14 : 0 }}
        transition={SNAPPY_SPRING}
        className={`w-3.5 h-3.5 rounded-full bg-light-surface-card shadow-sm transition-[width,margin] duration-100 motion-reduce:transition-none group-active:w-[17px] ${
          simplifyDebts ? "group-active:-ml-[3px]" : ""
        }`}
      />
    </span>
  );

  if (variant === "row") {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={simplifyDebts}
        onClick={toggleSimplifyDebts}
        className={`group w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 rounded-xl text-left hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${className}`.trim()}
      >
        <span className="min-w-0">
          <span className="block text-body-md font-semibold text-light-on-surface">
            Simplify debts
          </span>
          <span className="block text-body-sm text-light-on-surface-muted">
            Fewer payments, maybe to someone new
          </span>
        </span>
        {track}
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={simplifyDebts}
      onClick={toggleSimplifyDebts}
      className={`group min-h-tap md:min-h-[32px] -mr-1 px-1 inline-flex items-center gap-2 rounded-full text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${className}`.trim()}
    >
      <span>Simplify</span>
      {track}
    </button>
  );
}
