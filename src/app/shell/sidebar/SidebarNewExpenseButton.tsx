import { motion } from "motion/react";
import { Icon } from "@/components/Icon";
import { SNAPPY_SPRING } from "@/components/motion";

interface SidebarNewExpenseButtonProps {
  collapsed: boolean;
  canCreateExpense: boolean;
  onNewExpense: () => void;
}

/** Primary "+ New expense" call to action. */
export function SidebarNewExpenseButton({
  collapsed,
  canCreateExpense,
  onNewExpense,
}: SidebarNewExpenseButtonProps) {
  return (
    <>
      {collapsed ? (
        <div className="flex justify-center">
          <motion.button
            type="button"
            onClick={onNewExpense}
            aria-disabled={!canCreateExpense || undefined}
            aria-label="New expense"
            title="New expense (N)"
            whileTap={canCreateExpense ? { scale: 0.96 } : undefined}
            transition={SNAPPY_SPRING}
            className="w-10 h-10 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center hover:opacity-90 aria-disabled:opacity-40 aria-disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <Icon name="add" size={18} />
          </motion.button>
        </div>
      ) : (
        <motion.button
          type="button"
          onClick={onNewExpense}
          aria-disabled={!canCreateExpense || undefined}
          whileTap={canCreateExpense ? { scale: 0.96 } : undefined}
          transition={SNAPPY_SPRING}
          className="w-full min-h-tap px-4 rounded-full bg-obsidian text-on-obsidian text-body-sm font-semibold flex items-center justify-between hover:opacity-90 aria-disabled:opacity-40 aria-disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <span className="inline-flex items-center gap-2">
            <Icon name="add" size={16} />
            <span>New expense</span>
          </span>
          <kbd className="px-2 py-0.5 rounded-sm bg-light-secondary text-on-obsidian font-mono text-caption leading-4 font-medium">
            N
          </kbd>
        </motion.button>
      )}
    </>
  );
}
