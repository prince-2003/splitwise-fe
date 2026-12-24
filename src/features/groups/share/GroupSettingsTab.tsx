import { useAppStore } from "@/store";
import { Button } from "@/components/Button";
import { ConfirmAction } from "@/components/ConfirmAction";
import { Icon, type IconName } from "@/components/Icon";
import { SelectDropdown } from "@/components/SelectDropdown";
import type {
  GroupSettingsForm,
} from "@/features/groups/share/useGroupSettingsForm";
import type { MemberRowData } from "@/features/groups/share/useMemberRows";

const GROUP_CATEGORIES: { id: string; label: string; icon: IconName }[] = [
  { id: "trip", label: "Trip", icon: "flight" },
  { id: "travel", label: "Travel", icon: "directions_car" },
  { id: "rent", label: "Rent", icon: "home" },
  { id: "food", label: "Food", icon: "restaurant" },
  { id: "default", label: "General", icon: "group" },
];

interface GroupSettingsTabProps {
  form: GroupSettingsForm;
  isOwner: boolean;
  isMyBalanceSettled: boolean;
  ownerId: string;
  currentUserId: string;
  memberRows: MemberRowData[];
}

export function GroupSettingsTab({
  form,
  isOwner,
  isMyBalanceSettled,
  ownerId,
  currentUserId,
  memberRows,
}: GroupSettingsTabProps) {
  const pushToast = useAppStore((s) => s.pushToast);
  const {
    groupNameInput,
    setGroupNameInput,
    groupCategoryInput,
    setGroupCategoryInput,
    kittyEnabledInput,
    setKittyEnabledInput,
    kittyHolderInput,
    setKittyHolderInput,
    savingSettings,
    archiving,
    leaving,
    isArchived,
    kittyNotice,
    handleSaveSettings,
    handleToggleArchive,
    handleLeaveGroup,
  } = form;

  return (
    <div className="space-y-4">
      {isOwner ? (
        <>
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="bg-light-surface-subtle rounded-xl p-4 space-y-4"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="edit-group-name"
                className="block text-label-sm text-light-on-surface-muted"
              >
                Group Name
              </label>
              <input
                id="edit-group-name"
                type="text"
                required
                disabled={isArchived || savingSettings}
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
                className="min-h-tap w-full px-3.5 rounded-lg bg-light-surface-card border border-warm-stone text-body-md text-light-on-surface focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-60"
              />
            </div>

            <div className="space-y-2">
              <span className="block text-label-sm text-light-on-surface-muted">
                Category
              </span>
              <div className="flex flex-wrap gap-2">
                {GROUP_CATEGORIES.map((cat) => {
                  const selected = groupCategoryInput === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={isArchived || savingSettings}
                      onClick={() => setGroupCategoryInput(cat.id)}
                      aria-pressed={selected}
                      className={`min-h-control px-3.5 rounded-full inline-flex items-center gap-1.5 text-label-sm transition-colors cursor-pointer disabled:opacity-60 ${
                        selected
                          ? "bg-obsidian text-on-obsidian"
                          : "bg-light-surface-card border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle"
                      }`}
                    >
                      <Icon name={cat.icon} size={15} />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Trip Kitty Pool Toggle & Holder */}
            <div className="pt-1 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <label
                    htmlFor="enable-trip-kitty"
                    className="block text-body-sm font-semibold text-light-on-surface"
                  >
                    Enable Trip Kitty Pool
                  </label>
                  <p className="text-caption text-light-on-surface-muted">
                    Track a shared cash pool held by one member for group
                    expenses.
                  </p>
                </div>
                <button
                  id="enable-trip-kitty"
                  type="button"
                  role="switch"
                  aria-checked={kittyEnabledInput}
                  disabled={isArchived || savingSettings}
                  onClick={() => setKittyEnabledInput((prev) => !prev)}
                  className={`group w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer disabled:opacity-60 ${
                    kittyEnabledInput
                      ? "bg-obsidian justify-end"
                      : "bg-light-on-surface-muted justify-start"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-on-obsidian shadow-sm transition-[width] duration-100 motion-reduce:transition-none group-enabled:group-active:w-6" />
                </button>
              </div>

              {kittyEnabledInput && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="kitty-holder-select"
                    className="block text-label-sm text-light-on-surface-muted"
                  >
                    Kitty holder
                  </label>
                  <SelectDropdown
                    id="kitty-holder-select"
                    ariaLabel="Kitty holder"
                    variant="field"
                    disabled={isArchived || savingSettings}
                    value={kittyHolderInput || ownerId}
                    onChange={setKittyHolderInput}
                    options={memberRows.map((m) => ({
                      value: m.id,
                      label:
                        m.id === currentUserId ? `${m.name} (You)` : m.name,
                    }))}
                  />
                </div>
              )}
              {kittyNotice && (
                <p role="status" className="text-caption text-light-on-surface-muted">
                  {kittyNotice}
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isArchived || !groupNameInput.trim()}
                loading={savingSettings}
                loadingText="Saving..."
              >
                Save
              </Button>
            </div>
          </form>

          <div className="bg-light-surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-title-md font-semibold text-light-on-surface">
                {isArchived ? "Restore group" : "Archive group"}
              </h3>
              <p className="text-body-sm text-light-on-surface-muted">
                {isArchived
                  ? "Restore this group to allow new expenses and settlements."
                  : "Archived groups become read-only and tuck away on your dashboard."}
              </p>
            </div>

            <ConfirmAction
              idleLabel={
                <>
                  <Icon name="archive" size={14} />
                  <span>{isArchived ? "Unarchive group" : "Archive group"}</span>
                </>
              }
              confirmLabel={isArchived ? "Confirm restore" : "Confirm archive"}
              cancelLabel="Cancel"
              variant={isArchived ? "neutral" : "danger"}
              busy={archiving}
              busyLabel={isArchived ? "Restoring..." : "Archiving..."}
              onConfirm={handleToggleArchive}
            />
          </div>
        </>
      ) : (
        <div className="bg-light-surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-title-md font-semibold text-light-on-surface">
              Leave group
            </h3>
            <p className="text-body-sm text-light-on-surface-muted">
              {isMyBalanceSettled
                ? "Leave this group and remove it from your workspace."
                : "Settle your balance in this group before leaving."}
            </p>
          </div>

          <ConfirmAction
            idleLabel={
              <>
                {!isMyBalanceSettled && <Icon name="lock" size={13} />}
                <span>Leave group</span>
              </>
            }
            confirmLabel="Confirm leave"
            cancelLabel="Cancel"
            variant="danger"
            disabled={!isMyBalanceSettled}
            disabledTitle="Settle your balance before leaving"
            onDisabledClick={() =>
              pushToast(
                "Settle your balance before leaving this group.",
                "error"
              )
            }
            busy={leaving}
            busyLabel="Leaving..."
            onConfirm={handleLeaveGroup}
          />
        </div>
      )}
    </div>
  );
}
