import { motion } from "motion/react";
import { Icon } from "@/components/Icon";

/** Swings once when a reminder goes out; stays still on rows already reminded when they appear. */
export function RingingBell({ rung }: { rung: boolean }) {
  return (
    <motion.span
      aria-hidden="true"
      className="inline-flex origin-[50%_15%]"
      initial={false}
      animate={{ rotate: rung ? [0, 18, -16, 12, -8, 4, 0] : 0 }}
      transition={{ duration: 0.54, ease: "easeInOut" }}
    >
      <Icon name="notifications" size={14} />
    </motion.span>
  );
}
