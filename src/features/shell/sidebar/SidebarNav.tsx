import { motion } from "motion/react";
import { useAppStore } from "@/core/store";
import type { NavSection } from "@/core/types";
import { Icon, type IconName } from "@/ui/Icon";
import { FADE_TRANSITION, SNAPPY_SPRING } from "@/ui/motion";

interface SidebarNavProps {
  collapsed: boolean;
  hasTrustedAccountAccess: boolean;
  unreadNudgesCount: number;
  onOpenVerify?: () => void;
}

/** The selected item's background; it slides to the next item selected. */
function ActivePill() {
  return (
    <motion.span
      aria-hidden="true"
      layoutId="sidebar-active"
      transition={SNAPPY_SPRING}
      className="absolute -inset-px -z-10 rounded-[inherit] bg-light-surface-card border border-warm-stone"
    />
  );
}

/** Primary workspace navigation (dashboard, activity, friends, devices). */
export function SidebarNav({
  collapsed,
  hasTrustedAccountAccess,
  unreadNudgesCount,
  onOpenVerify,
}: SidebarNavProps) {
  const { currentUser, activeNav, setActiveNav } = useAppStore();

  const navItems: { id: NavSection; label: string; icon: IconName }[] = [
    { id: "dashboard", label: "Dashboard", icon: "grid_view" },
    { id: "activity", label: "Activity", icon: "receipt_long" },
    { id: "friends", label: "Friends", icon: "group" },
    ...(hasTrustedAccountAccess
      ? [{ id: "devices" as const, label: "Devices", icon: "devices" as const }]
      : []),
  ];

  return (
    <nav aria-label="Workspace navigation" className="space-y-1">
      {!collapsed && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={FADE_TRANSITION}
        >
          <p className="px-2.5 pb-1 text-caption leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted">
            Workspace
          </p>
        </motion.div>
      )}
      {navItems.map((item) => {
        const active = activeNav === item.id;
        const showUnreadDot =
          item.id === "activity" && unreadNudgesCount > 0;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active ? "page" : undefined}
            aria-label={
              showUnreadDot
                ? `${item.label} (${unreadNudgesCount} unread)`
                : item.label
            }
            title={collapsed ? item.label : undefined}
            onClick={() => setActiveNav(item.id, null)}
            className={
              collapsed
                ? `relative isolate w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                    active
                      ? "border border-transparent text-light-on-surface"
                      : "text-light-on-surface-muted hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                  }`
                : `relative isolate w-full min-h-control px-3 rounded-lg flex items-center gap-2 text-body-sm font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                    active
                      ? "border border-transparent text-light-on-surface"
                      : "text-light-on-surface-muted hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                  }`
            }
          >
            {active && <ActivePill />}
            <Icon name={item.icon} size={18} />
            {collapsed && showUnreadDot && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-coral"
              />
            )}
            {!collapsed && (
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={FADE_TRANSITION}
                className="truncate"
              >
                {item.label}
              </motion.span>
            )}
            {!collapsed && showUnreadDot && (
              <span
                aria-hidden="true"
                className="ml-auto w-2 h-2 rounded-full bg-coral shrink-0"
              />
            )}
          </button>
        );
      })}
      {currentUser && !hasTrustedAccountAccess && (
        <button
          type="button"
          aria-current={activeNav === "devices" ? "page" : undefined}
          aria-label="Verify device"
          title={collapsed ? "Verify device" : undefined}
          onClick={() =>
            onOpenVerify ? onOpenVerify() : setActiveNav("devices", null)
          }
          className={
            collapsed
              ? `relative isolate w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                  activeNav === "devices"
                    ? "border border-transparent text-light-on-surface"
                    : "text-on-amber-tint hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                }`
              : `relative isolate w-full min-h-control px-3 rounded-lg flex items-center gap-2 text-body-sm font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                  activeNav === "devices"
                    ? "border border-transparent text-light-on-surface"
                    : "text-on-amber-tint hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                }`
          }
        >
          {activeNav === "devices" && <ActivePill />}
          <Icon name="lock" size={18} />
          {!collapsed && (
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={FADE_TRANSITION}
              className="truncate"
            >
              Verify device
            </motion.span>
          )}
        </button>
      )}
    </nav>
  );
}
