import { lazy, Suspense, useState } from "react";
import { useAppStore } from "@/store";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { SettingsRow, SettingsSection } from "@/components/SettingsList";

const LazyDeleteAccountModal = lazy(() =>
  import("@/features/account/DeleteAccountModal").then((m) => ({
    default: m.DeleteAccountModal,
  }))
);

/** Download-your-data and delete-account rows, plus the legal links. */
export function PrivacyDataSection({
  onOpenDeleteAccount,
}: {
  onOpenDeleteAccount?: () => void;
}) {
  const exportMyData = useAppStore((s) => s.exportMyData);
  const pushToast = useAppStore((s) => s.pushToast);
  const [exportingData, setExportingData] = useState(false);
  const [localDeleteOpen, setLocalDeleteOpen] = useState(false);

  const handleExportData = async () => {
    if (exportingData) return;
    setExportingData(true);
    try {
      await exportMyData();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not download data export.",
        "error"
      );
    } finally {
      setExportingData(false);
    }
  };

  const linkClass =
    "underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm";

  return (
    <>
      <SettingsSection title="Privacy & data" titleId="privacy-data-heading">
        <SettingsRow
          icon={<Icon name="download" size={18} />}
          title="Download your data"
          description="A JSON copy of your profile, groups and expenses."
          trailing={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={exportingData}
              loadingText="Downloading..."
              aria-label="Download my data (JSON)"
              onClick={() => void handleExportData()}
              className="!px-3.5"
            >
              Download
            </Button>
          }
        />
        <SettingsRow
          icon={<Icon name="delete" size={18} className="text-light-error" />}
          title="Delete account"
          tone="danger"
          description="Removes your details, devices and passkeys. Group balances stay correct for others."
          trailing={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                onOpenDeleteAccount
                  ? onOpenDeleteAccount()
                  : setLocalDeleteOpen(true)
              }
              aria-label="Delete account"
              className="!px-3.5 !text-light-error"
            >
              Delete
            </Button>
          }
        />
      </SettingsSection>

      <p className="px-1 text-body-sm text-light-on-surface-muted">
        <a
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          Privacy Policy
        </a>
        <span aria-hidden="true"> · </span>
        <a
          href="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          Terms of Service
        </a>
      </p>

      {!onOpenDeleteAccount && localDeleteOpen && (
        <Suspense fallback={null}>
          <LazyDeleteAccountModal
            isOpen={localDeleteOpen}
            onClose={() => setLocalDeleteOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
