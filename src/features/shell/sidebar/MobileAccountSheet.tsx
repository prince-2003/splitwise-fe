import { useAppStore } from "@/store";
import { SwitchAccountControl } from "@/features/account/SwitchAccountControl";
import { ThemeSwitch } from "@/features/account/ThemeSwitch";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";

export interface MobileAccountSheetProps {
  isOpen: boolean;
  onClose: () => void;
  hasTrustedAccountAccess: boolean;
  isFetching?: boolean;
  onRefresh?: () => void | Promise<void>;
  onOpenIdentity: () => void;
  onOpenAccountLink: () => void;
}

/**
 * Mobile profile & sync drawer triggered from the top-right avatar on < 768px.
 */
export function MobileAccountSheet({
  isOpen,
  onClose,
  hasTrustedAccountAccess,
  isFetching = false,
  onRefresh,
  onOpenIdentity,
  onOpenAccountLink,
}: MobileAccountSheetProps) {
  const {
    currentUser,
    isOnline,
    isSyncingQueue,
    pendingQueue,
    pendingApprovalRequest,
    approvalStatus,
    flushQueue,
    setActiveNav,
  } = useAppStore();

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={currentUser ? currentUser.name : "Account"}
      subtitle={currentUser?.email}
    >
      <div className="p-5 space-y-4">
        {/* Sync bar */}
        <div className="bg-alabaster border border-warm-stone rounded-xl p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isSyncingQueue
                  ? "bg-amber motion-safe:animate-pulse"
                  : !isOnline || pendingQueue.length > 0
                  ? "bg-amber"
                  : isFetching
                  ? "bg-emerald motion-safe:animate-pulse"
                  : "bg-emerald"
              }`}
              aria-hidden="true"
            />
            <span className="text-body-sm font-semibold text-light-on-surface">
              {!isOnline
                ? `Offline${pendingQueue.length > 0 ? ` · ${pendingQueue.length} pending` : ""}`
                : isSyncingQueue
                ? "Syncing changes..."
                : pendingQueue.length > 0
                ? `${pendingQueue.length} pending sync`
                : "All changes synced"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isOnline && pendingQueue.length > 0 && !isSyncingQueue && (
              <button
                type="button"
                onClick={() => void flushQueue()}
                className="min-h-tap md:min-h-control-sm px-3 rounded-full bg-obsidian text-on-obsidian text-label-sm font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                Sync now
              </button>
            )}
            {currentUser && onRefresh && (
              <button
                type="button"
                onClick={() => void onRefresh()}
                disabled={isFetching}
                className="min-h-tap md:min-h-control-sm px-3 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle disabled:opacity-40 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                {isFetching ? "Refreshing..." : "Refresh"}
              </button>
            )}
          </div>
        </div>

        <ThemeSwitch variant="sheet" />

        {currentUser ? (
          <div className="space-y-3">
            {hasTrustedAccountAccess && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setActiveNav("account", null);
                }}
                className="w-full min-h-tap-lg px-4 rounded-xl bg-light-surface-card border border-warm-stone flex items-center justify-between gap-3 text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-subtle cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                <span>Account</span>
                <span className="flex items-center gap-1 min-w-0 text-label-sm text-light-on-surface-muted font-normal">
                  <span className="truncate max-w-[160px]">
                    {currentUser.name}
                  </span>
                  <Icon name="chevron_right" size={16} />
                </span>
              </button>
            )}

            {hasTrustedAccountAccess &&
              !pendingApprovalRequest &&
              !approvalStatus && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccountLink();
                  }}
                  className="w-full min-h-tap-lg px-4 rounded-xl bg-obsidian text-on-obsidian flex items-center justify-center gap-2 text-label-lg font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  <span>Link another device</span>
                </button>
              )}

            <SwitchAccountControl variant="sheet" onDone={onClose} />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenIdentity();
            }}
            className="w-full min-h-tap-lg px-4 rounded-full bg-obsidian text-on-obsidian text-label-lg font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            Sign in
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
