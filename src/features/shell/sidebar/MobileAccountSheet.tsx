import { useAppStore } from "@/core/store";
import { SwitchAccountControl } from "@/features/shell/SwitchAccountControl";
import { ThemeSwitch } from "@/features/shell/ThemeSwitch";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { useDisplayNameEditor } from "./useDisplayNameEditor";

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
  } = useAppStore();

  const {
    editingName,
    setEditingName,
    nameInput,
    setNameInput,
    savingName,
    handleRenameSubmit,
  } = useDisplayNameEditor();

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        setEditingName(false);
        onClose();
      }}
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
                ? `Offline${pendingQueue.length > 0 ? ` • ${pendingQueue.length} pending` : ""}`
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
                className="min-h-[44px] md:min-h-[36px] px-3 rounded-full bg-obsidian text-on-obsidian text-label-sm font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                Sync now
              </button>
            )}
            {currentUser && onRefresh && (
              <button
                type="button"
                onClick={() => void onRefresh()}
                disabled={isFetching}
                className="min-h-[44px] md:min-h-[36px] px-3 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle disabled:opacity-40 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                {isFetching ? "Refreshing..." : "Refresh"}
              </button>
            )}
          </div>
        </div>

        <ThemeSwitch variant="sheet" />

        {currentUser ? (
          <div className="space-y-3">
            {editingName ? (
              <form
                onSubmit={(e) => void handleRenameSubmit(e)}
                className="flex items-center gap-2"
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
                  aria-label="Edit display name"
                  className="min-h-[44px] flex-1 min-w-0 px-4 rounded-full bg-alabaster border border-light-outline-input text-body-md text-light-on-surface focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-50"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={savingName}
                  loadingText="Saving..."
                  className="min-h-[44px] px-4 shrink-0"
                >
                  Save
                </Button>
                <button
                  type="button"
                  disabled={savingName}
                  onClick={() => setEditingName(false)}
                  className="min-h-[44px] px-3 rounded-full bg-alabaster border border-warm-stone text-body-sm font-semibold text-light-on-surface cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNameInput(currentUser.name);
                  setEditingName(true);
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-light-surface-card border border-warm-stone flex items-center justify-between text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-subtle cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                <span>Edit display name</span>
                <span className="text-label-sm text-light-on-surface-muted font-normal truncate max-w-[160px]">
                  {currentUser.name}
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
                  className="w-full min-h-[48px] px-4 rounded-xl bg-obsidian text-on-obsidian flex items-center justify-center gap-2 text-label-lg font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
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
            className="w-full min-h-[48px] px-4 rounded-full bg-obsidian text-on-obsidian text-label-lg font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            Sign in
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
