import { motion } from "motion/react";
import { useAppStore } from "@/core/store";
import { SwitchAccountControl } from "@/features/shell/SwitchAccountControl";
import { ThemeSwitch } from "@/features/shell/ThemeSwitch";
import { Icon } from "@/ui/Icon";
import { FADE_TRANSITION } from "@/ui/motion";
import { getInitials } from "./sidebarUtils";
import { SyncPill } from "./SyncPill";
import { useDisplayNameEditor } from "./useDisplayNameEditor";

interface SidebarFooterProps {
  collapsed: boolean;
  hasTrustedAccountAccess: boolean;
  isFetching: boolean;
  onRefresh?: () => void | Promise<void>;
  onToggleCollapse?: () => void;
  onOpenIdentity: () => void;
}

/** Sync status plus the profile card (inline rename) or sign-in button. */
export function SidebarFooter({
  collapsed,
  hasTrustedAccountAccess,
  isFetching,
  onRefresh,
  onToggleCollapse,
  onOpenIdentity,
}: SidebarFooterProps) {
  const { currentUser, pendingQueue, isSyncingQueue, isOnline } = useAppStore();
  const {
    editingName,
    setEditingName,
    nameInput,
    setNameInput,
    savingName,
    handleRenameSubmit,
  } = useDisplayNameEditor();

  const syncDotClass = !isOnline || isSyncingQueue || pendingQueue.length > 0
    ? `bg-amber ${isSyncingQueue ? "motion-safe:animate-pulse" : ""}`
    : `bg-emerald ${isFetching ? "motion-safe:animate-pulse" : ""}`;

  const syncTitle = !isOnline
    ? "Offline"
    : isSyncingQueue
    ? "Syncing changes..."
    : pendingQueue.length > 0
    ? `${pendingQueue.length} pending — click to sync`
    : "Synced — click to refresh";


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
        {collapsed ? (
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
            <SyncPill isFetching={isFetching} onRefresh={onRefresh} />
          </div>
        )}

        {currentUser ? (
          collapsed ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={`${currentUser.name} · Expand sidebar`}
              aria-label={`${currentUser.name} — Expand sidebar`}
              className="w-10 h-10 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-label-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              {getInitials(currentUser.name)}
            </button>
          ) : (
            <div className="bg-light-surface-card border border-warm-stone rounded-xl p-3 space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-caption leading-4 font-semibold shrink-0">
                  {getInitials(currentUser.name)}
                </div>
                <div className="min-w-0 flex-1">
                  {editingName ? (
                    <form
                      onSubmit={(e) => void handleRenameSubmit(e)}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        disabled={savingName}
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape" && !savingName) {
                            // Close only the editor, not the sheet/popover around it.
                            e.preventDefault();
                            e.stopPropagation();
                            setEditingName(false);
                          }
                        }}
                        aria-label="Display name"
                        className="w-full min-w-0 px-2 py-1 rounded-md bg-alabaster border border-light-outline-input text-label-sm text-light-on-surface focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={savingName}
                        aria-label="Save display name"
                        title={savingName ? "Saving..." : "Save"}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-light-success hover:bg-emerald-tint shrink-0 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                      >
                        <Icon
                          name="check"
                          size={13}
                          className={savingName ? "motion-safe:animate-pulse" : undefined}
                        />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-body-sm font-semibold text-light-on-surface truncate">
                        {currentUser.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setNameInput(currentUser.name);
                          setEditingName(true);
                        }}
                        aria-label="Edit your display name"
                        title="Edit your display name"
                        className="w-6 h-6 rounded-full flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle shrink-0 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                      >
                        <Icon name="edit" size={12} />
                      </button>
                    </div>
                  )}
                  <p className="text-caption leading-4 text-light-on-surface-muted truncate">
                    {hasTrustedAccountAccess
                      ? "Trusted device"
                      : "Limited access"}
                  </p>
                </div>
              </div>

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
