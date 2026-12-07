import { motion } from "motion/react";
import { BrandLogo } from "@/ui/BrandLogo";
import { Icon } from "@/ui/Icon";
import { FADE_TRANSITION, SNAPPY_SPRING } from "@/ui/motion";

interface SidebarBrandHeaderProps {
  collapsed: boolean;
  onToggleCollapse?: () => void;
}

/** Brand logo row with the collapse/expand trigger. */
export function SidebarBrandHeader({
  collapsed,
  onToggleCollapse,
}: SidebarBrandHeaderProps) {
  return (
    <motion.div
      key={collapsed ? "brand-collapsed" : "brand-expanded"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={FADE_TRANSITION}
    >
      {collapsed ? (
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar (Ctrl+B)"
            aria-label="Expand sidebar"
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <BrandLogo size={24} />
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <BrandLogo size={24} />
            <span className="font-semibold text-title-md tracking-tight text-light-on-surface whitespace-nowrap">
              Splitr
            </span>
            <span className="hidden xl:inline-flex text-caption leading-4 font-mono font-medium px-1.5 py-0.5 rounded bg-light-surface-card border border-warm-stone text-light-on-surface-muted shrink-0">
              INR
            </span>
          </div>

          {onToggleCollapse && (
            <motion.button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar (Ctrl+B)"
              whileTap={{ scale: 0.96 }}
              transition={SNAPPY_SPRING}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="panel_left" size={16} />
            </motion.button>
          )}
        </div>
      )}
    </motion.div>
  );
}
