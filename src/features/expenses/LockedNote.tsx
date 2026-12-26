import { useState } from "react";
import { motion } from "motion/react";
import { Icon } from "@/components/Icon";
import { haptic } from "@/components/haptics";

const REASON = "Locked. Involves someone who left or deleted their account.";

/** Why an expense can't change. The person who added it gets an Edit button that shakes "no". */
export function LockedNote({ owner }: { owner: boolean }) {
  const [refused, setRefused] = useState(0);
  return (
    <div className="flex items-center gap-2 min-w-0 flex-1 basis-full">
      {owner && (
        <motion.button
          key={refused}
          type="button"
          aria-disabled="true"
          aria-label="Edit (locked)"
          animate={refused ? { x: [0, -5, 5, -3, 3, 0] } : undefined}
          transition={{ duration: 0.34, ease: "easeInOut" }}
          onClick={() => {
            haptic("warning");
            setRefused((n) => n + 1);
          }}
          className="shrink-0 min-h-tap md:min-h-control-sm inline-flex items-center gap-1.5 px-3 rounded-full border border-warm-stone text-label-sm font-semibold text-light-on-surface-muted cursor-not-allowed focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <Icon name="lock" size={14} />
          Edit
        </motion.button>
      )}
      <p className="text-label-sm text-light-on-surface-muted min-w-0">{REASON}</p>
    </div>
  );
}
