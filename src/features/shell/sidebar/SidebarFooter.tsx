import { motion } from "motion/react";
import { useAppStore } from "@/core/store";
import { SwitchAccountControl } from "@/features/shell/SwitchAccountControl";
import { ThemeSwitch } from "@/features/shell/ThemeSwitch";
import { Icon } from "@/ui/Icon";
import { FADE_TRANSITION } from "@/ui/motion";
import { getInitials } from "@/features/shell/sidebar/sidebarUtils";
import { SyncPill } from "@/features/shell/sidebar/SyncPill";
import { useSyncNeedsAttention } from "@/features/shell/sidebar/useSyncNeedsAttention";

interface SidebarFooterProps {
  collapsed: boolean;
  hasTrustedAccountAccess: boolean;
  isFetching: boolean;
  onRefresh?: () => void | Promise<void>;
  onToggleCollapse?: () => void;
  onOpenIdentity: () => void;
}

/** Sync status plus the profile card (opens Account) or sign-in button. */
export function SidebarFooter({
  collapsed,
  hasTrustedAccountAccess,
  onToggleCollapse,
  onOpenIdentity,
}: SidebarFooterProps) {
  const {
    currentUser,
    pendingQueue,
    isSyncingQueue,
    isOnline,
    activeNav,
    setActiveNav,
  } = useAppStore();
  const showSync = useSyncNeedsAttention();

  const syncDotClass = `bg-amber ${isSyncingQueue ? "motion-safe:animate-pulse" : ""}`;

  const syncTitle = !isOnline
    ? "Offline"
    : isSyncingQueue
    ? "Syncing changes..."
    : `${pendingQueue.length} pending`;


  return (
    <div
      className={`border-t border-warm-stone shrink-0 ${
        collapsed ? "p-2" : "p-3"
      }`}
    >
      <motion.div
        key={collapsed ? "footer-collapsed" : "footer-expanded"}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={FADE_TRANSITION}
        className={collapsed ? "flex flex-col items-center gap-2" : "space-y-2"}
      >
        {!showSync ? null : collapsed ? (
          <span
            title={syncTitle}
            aria-label={syncTitle}
            className="w-7 h-7 rounded-full bg-light-surface-card border border-warm-stone flex items-center justify-center"
          >
            <span
              className={`w-2 h-2 rounded-full ${syncDotClass}`}
              aria-hidden="true"
            />
          </span>
        ) : (
          <div className="flex items-center justify-between px-0.5">
            <SyncPill />
          </div>
        )}

        {currentUser ? (
          collapsed ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={`${currentUser.name} · Expand sidebar`}
              aria-label={`${currentUser.name}: Expand sidebar`}
              className="w-10 h-10 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-label-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              {getInitials(currentUser.name)}
            </button>
          ) : (
            <div className="bg-light-surface-card border border-warm-stone rounded-xl p-3 space-y-2">
              <button
                type="button"
                disabled={!hasTrustedAccountAccess}
                onClick={() => setActiveNav("account", null)}
                aria-label={`Account: ${currentUser.name}`}
                aria-current={activeNav === "account" ? "page" : undefined}
                title="Account"
                className="w-full flex items-center gap-2 text-left rounded-lg -m-1 p-1 enabled:hover:bg-light-surface-subtle enabled:cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                <div className="w-8 h-8 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-caption leading-4 font-semibold shrink-0">
                  {getInitials(currentUser.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-semibold text-light-on-surface truncate">
                    {currentUser.name}
                  </p>
                  <p className="text-caption leading-4 text-light-on-surface-muted truncate">
                    {hasTrustedAccountAccess
                      ? "Trusted device"
                      : "Limited access"}
                  </p>
                </div>
                {hasTrustedAccountAccess && (
                  <Icon
                    name="chevron_right"
                    size={16}
                    className="text-light-on-surface-muted shrink-0"
                  />
                )}
              </button>

              <div className="pt-2 border-t border-warm-stone">
                <SwitchAccountControl variant="compact" />
              </div>
              <div className="pt-2 border-t border-warm-stone">
                <ThemeSwitch variant="compact" />
              </div>
            </div>
          )
        ) : collapsed ? (
          <button
            type="button"
            onClick={onOpenIdentity}
            title="Sign in"
            aria-label="Sign in"
            className="w-10 h-10 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <Icon name="key" size={16} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenIdentity}
            className="w-full min-h-[42px] px-4 rounded-full bg-obsidian text-on-obsidian text-body-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            Sign in
          </button>
        )}
      </motion.div>
    </div>
  );
}
