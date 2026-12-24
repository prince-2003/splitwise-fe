import { useAppStore } from "@/core/store";
import { EmailVerificationBanner } from "@/features/banners/EmailVerificationBanner";
import { useDisplayNameEditor } from "@/features/shell/sidebar/useDisplayNameEditor";
import { getInitials } from "@/features/shell/sidebar/sidebarUtils";
import { Button } from "@/ui/Button";
import { SettingsRow, SettingsSection } from "@/ui/SettingsList";
import { PrivacyDataSection } from "@/features/account/PrivacyDataSection";
import { UpiIdEditor } from "@/features/account/UpiIdEditor";

export interface AccountViewProps {
  onOpenDeleteAccount?: () => void;
}

/** Profile, UPI ID and privacy controls for the signed-in user. */
export function AccountView({ onOpenDeleteAccount }: AccountViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const {
    editingName,
    setEditingName,
    nameInput,
    setNameInput,
    savingName,
    handleRenameSubmit,
  } = useDisplayNameEditor();

  return (
    <div className="space-y-6">
      <h1 className="text-headline-lg font-bold text-light-on-surface">
        Account
      </h1>

      <SettingsSection title="Profile" titleId="profile-settings-heading">
        {currentUser && (
          <SettingsRow
            icon={
              <span className="text-label-sm font-semibold">
                {getInitials(currentUser.name)}
              </span>
            }
            title={
              editingName ? (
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
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingName(false);
                      }
                    }}
                    aria-label="Display name"
                    className="min-h-tap flex-1 min-w-0 px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md font-normal text-light-on-surface focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-50"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={savingName}
                    loadingText="Saving..."
                    className="!min-h-tap shrink-0"
                  >
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={savingName}
                    onClick={() => setEditingName(false)}
                    className="!min-h-tap shrink-0 !px-3"
                  >
                    Cancel
                  </Button>
                </form>
              ) : (
                <span className="block truncate">{currentUser.name}</span>
              )
            }
            description={
              editingName ? undefined : (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
                  <span className="truncate">{currentUser.email}</span>
                  <EmailVerificationBanner placement="settings" />
                </div>
              )
            }
            trailing={
              editingName ? undefined : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label="Edit display name"
                  onClick={() => {
                    setNameInput(currentUser.name);
                    setEditingName(true);
                  }}
                  className="!px-3.5"
                >
                  Edit
                </Button>
              )
            }
          />
        )}
      </SettingsSection>

      <SettingsSection title="Payments" titleId="payments-heading">
        <UpiIdEditor />
      </SettingsSection>

      <PrivacyDataSection onOpenDeleteAccount={onOpenDeleteAccount} />
    </div>
  );
}
