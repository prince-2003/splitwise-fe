import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { copyToClipboard } from "@/core/clipboard";
import { formatShortDate } from "@/core/ledger";
import { useAppStore } from "@/core/store";
import {
  useAccountPasskeysQuery,
  useAccountRecoveryCodesStatusQuery,
} from "@/hooks/useAccountRecoveryQueries";
import { Badge } from "@/ui/Badge";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { Icon } from "@/ui/Icon";
import { LIST_SPRING, staggerDelay } from "@/ui/motion";
import { LedgerSkeletonRows } from "@/ui/Skeleton";
import {
  downloadRecoveryCodesTxt,
  generateBackupRecoveryCodes,
  isPasskeyAlreadyRegisteredError,
  isPasskeyCancelledError,
  isPasskeySupported,
  registerDevicePasskey,
  removeDevicePasskey,
} from "@/utils/accountRecovery";

export interface SecurityRecoverySectionsProps {
  hasTrustedAccountAccess: boolean;
}

function InfoToggleButton({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={label}
      className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
        open
          ? "bg-light-surface-subtle text-light-on-surface"
          : "text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle"
      }`}
    >
      <Icon name="info" size={16} />
    </button>
  );
}

function InfoDisclosure({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
          className="bg-light-surface-subtle border border-warm-stone rounded-lg px-3 py-2 text-body-sm text-light-on-surface-muted"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SecurityRecoverySections({
  hasTrustedAccountAccess,
}: SecurityRecoverySectionsProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const pushToast = useAppStore((s) => s.pushToast);

  const canManageRecovery = hasTrustedAccountAccess && !!currentUser?.id;

  const passkeysQuery = useAccountPasskeysQuery(canManageRecovery);
  const recoveryStatusQuery =
    useAccountRecoveryCodesStatusQuery(canManageRecovery);

  const [addingPasskey, setAddingPasskey] = useState(false);
  const [removingCredentialId, setRemovingCredentialId] = useState<
    string | null
  >(null);
  const [generatingCodes, setGeneratingCodes] = useState(false);
  const [revealedCodes, setRevealedCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [passkeysInfoOpen, setPasskeysInfoOpen] = useState(false);
  const [backupCodesInfoOpen, setBackupCodesInfoOpen] = useState(false);

  if (!canManageRecovery || !currentUser) {
    return null;
  }

  const passkeySupported = isPasskeySupported();
  const passkeys = passkeysQuery.data?.passkeys ?? [];
  const passkeyCount = passkeysQuery.data?.count ?? passkeys.length;
  const passkeyMax = passkeysQuery.data?.max ?? 10;
  const passkeyLimitReached = passkeyCount >= passkeyMax;

  const recoveryStatus = recoveryStatusQuery.data;
  const isLowRemainingCodes =
    !!recoveryStatus?.hasCodes && recoveryStatus.remainingCount <= 2;

  const handleAddPasskey = async () => {
    if (addingPasskey || passkeyLimitReached) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast("You are offline — reconnect to add a passkey.", "error");
      return;
    }
    setAddingPasskey(true);
    try {
      await registerDevicePasskey(currentUser.id);
      pushToast("Passkey added to your account", "success");
    } catch (err) {
      if (isPasskeyCancelledError(err)) {
        return;
      }
      if (isPasskeyAlreadyRegisteredError(err)) {
        pushToast(
          "This authenticator already has a passkey saved for your account.",
          "info"
        );
        return;
      }
      pushToast(
        err instanceof Error ? err.message : "Could not register passkey.",
        "error"
      );
    } finally {
      setAddingPasskey(false);
    }
  };

  const handleRemovePasskey = async (credentialId: string) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast("You are offline — reconnect to remove a passkey.", "error");
      return;
    }
    setRemovingCredentialId(credentialId);
    try {
      await removeDevicePasskey(currentUser.id, credentialId);
      pushToast("Passkey removed", "info");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not remove passkey.",
        "error"
      );
    } finally {
      setRemovingCredentialId(null);
    }
  };

  const handleGenerateCodes = async () => {
    if (generatingCodes) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast(
        "You are offline — reconnect to generate recovery codes.",
        "error"
      );
      return;
    }
    setGeneratingCodes(true);
    try {
      const res = await generateBackupRecoveryCodes(currentUser.id);
      setCopiedCodes(false);
      setRevealedCodes(res.codes);
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : "Could not generate recovery codes.",
        "error"
      );
    } finally {
      setGeneratingCodes(false);
    }
  };

  const handleCopyAllCodes = async () => {
    if (!revealedCodes) return;
    const ok = await copyToClipboard(revealedCodes.join("\n"));
    if (!ok) {
      pushToast("Could not copy recovery codes", "error");
      return;
    }
    setCopiedCodes(true);
    pushToast("Recovery codes copied", "success");
    window.setTimeout(() => setCopiedCodes(false), 2500);
  };

  const handleDownloadCodes = () => {
    if (!revealedCodes) return;
    downloadRecoveryCodesTxt(currentUser.email, revealedCodes);
    pushToast("Downloaded splitr-recovery-codes.txt", "success");
  };

  const handleCloseRevealSheet = () => {
    setRevealedCodes(null);
    setCopiedCodes(false);
  };

  return (
    <>
      {/* Section A — Multi-Passkey Backup */}
      <section aria-label="Passkeys" className="space-y-3">
        <header className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="text-headline-md font-semibold text-light-on-surface min-w-0 truncate">
                Passkeys (
                <span className="tabular-mono">
                  {passkeyCount}/{passkeyMax}
                </span>
                )
              </h2>
              <InfoToggleButton
                open={passkeysInfoOpen}
                onToggle={() => setPasskeysInfoOpen((prev) => !prev)}
                label="About passkeys"
              />
            </div>

            {passkeySupported && (
              <Button
                variant="primary"
                size="sm"
                loading={addingPasskey}
                loadingText="Adding..."
                onClick={() => void handleAddPasskey()}
                disabled={addingPasskey || passkeyLimitReached}
                title={
                  passkeyLimitReached
                    ? `Maximum of ${passkeyMax} passkeys reached`
                    : undefined
                }
                className="shrink-0 !min-h-[44px] md:!min-h-[36px] !px-3"
              >
                <Icon name="key" size={15} />
                <span>
                  {passkeyLimitReached
                    ? `Limit (${passkeyMax}/${passkeyMax})`
                    : "Add passkey"}
                </span>
              </Button>
            )}
          </div>
          <InfoDisclosure open={passkeysInfoOpen}>
            <div className="space-y-2">
              <p>
                Sign in quickly with Face ID, Touch ID, Windows Hello, or a
                nearby phone.
              </p>
              <div className="flex items-start gap-2 pt-1.5 border-t border-warm-stone/70">
                <Icon
                  name="qr_code_2"
                  size={16}
                  className="text-light-on-surface-muted mt-0.5 shrink-0"
                />
                <p>
                  Using a passkey from another phone? Choose{" "}
                  <span className="font-semibold text-light-on-surface">
                    &ldquo;Use a phone or tablet&rdquo;
                  </span>{" "}
                  when prompted and scan the QR code.
                </p>
              </div>
            </div>
          </InfoDisclosure>
        </header>

        {!passkeySupported && (
          <Card variant="subtle" padding="sm" className="px-3.5 py-2.5">
            <p className="text-body-sm text-light-on-surface-muted">
              Passkeys are not supported in this browser. You can still use
              backup recovery codes or a device pairing link.
            </p>
          </Card>
        )}

        {passkeysQuery.isLoading && passkeys.length === 0 ? (
          <LedgerSkeletonRows count={2} />
        ) : passkeys.length === 0 ? (
          <Card variant="elevated" padding="lg" className="py-7 px-5 text-center space-y-2">
            <p className="text-title-md font-semibold text-light-on-surface">
              No passkeys added yet
            </p>
            <p className="text-body-sm text-light-on-surface-muted max-w-md mx-auto">
              Add a passkey so you can instantly recover your account even if you
              clear browser data or switch phones.
            </p>
          </Card>
        ) : (
          <Card
            variant="elevated"
            padding="none"
            className="divide-y divide-warm-stone overflow-hidden"
          >
            <AnimatePresence initial={false}>
              {passkeys.map((pk, idx) => {
                const dateParts: string[] = [];
                if (pk.createdAt) {
                  dateParts.push(`Added ${formatShortDate(pk.createdAt)}`);
                }
                if (pk.lastUsedAt) {
                  dateParts.push(`Last used ${formatShortDate(pk.lastUsedAt)}`);
                }

                return (
                  <motion.div
                    key={pk.credentialId}
                    initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition:
                        idx < 6
                          ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                          : { duration: 0 },
                    }}
                    exit={{
                      opacity: 0,
                      scale: 0.97,
                      transition: { duration: 0.15 },
                    }}
                  >
                    <div className="p-[clamp(0.875rem,3vw,1.25rem)] flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 flex-1 min-w-0">
                        <div className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center shrink-0">
                          <Icon
                            name="key"
                            size={19}
                            className="text-light-on-surface"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-title-md font-semibold text-light-on-surface min-w-0 flex-1 truncate">
                              {pk.label || "Passkey"}
                            </p>
                            <Badge
                              variant={pk.backedUp ? "emerald" : "amber"}
                              size="sm"
                              className="shrink-0"
                            >
                              {pk.backedUp ? "Synced" : "Device-only"}
                            </Badge>
                          </div>
                          <p className="text-body-sm text-light-on-surface-muted truncate">
                            {dateParts.length > 0
                              ? dateParts.join(" • ")
                              : "Ready for sign-in"}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        <ConfirmAction
                          compact
                          idleLabel="Remove"
                          confirmLabel="Confirm"
                          cancelLabel="Cancel"
                          busyLabel="Removing..."
                          variant="danger"
                          busy={removingCredentialId === pk.credentialId}
                          ariaLabel={`Remove ${pk.label || "passkey"}`}
                          onConfirm={() => handleRemovePasskey(pk.credentialId)}
                        />
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </Card>
        )}
      </section>

      {/* Section B — One-Time Backup codes */}
      <section aria-label="Backup codes" className="space-y-3">
        <header className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="text-headline-md font-semibold text-light-on-surface min-w-0 truncate">
                Backup codes
              </h2>
              <InfoToggleButton
                open={backupCodesInfoOpen}
                onToggle={() => setBackupCodesInfoOpen((prev) => !prev)}
                label="About backup codes"
              />
            </div>

            {recoveryStatus?.hasCodes ? (
              <Badge
                variant={isLowRemainingCodes ? "amber" : "emerald"}
                size="sm"
                className="shrink-0"
              >
                <span className="tabular-mono">
                  {recoveryStatus.remainingCount} of {recoveryStatus.totalCount}{" "}
                  remaining
                </span>
              </Badge>
            ) : (
              <Badge variant="neutral" size="sm" className="shrink-0">
                Not generated
              </Badge>
            )}
          </div>
          <InfoDisclosure open={backupCodesInfoOpen}>
            8 one-time codes to get back into your account anytime. Each code
            works once.
          </InfoDisclosure>
        </header>

        <Card
          variant={isLowRemainingCodes ? "amber" : "elevated"}
          padding="lg"
          className="p-[clamp(0.875rem,3vw,1.25rem)]"
        >
          {recoveryStatusQuery.isLoading && !recoveryStatus ? (
            <LedgerSkeletonRows count={1} />
          ) : recoveryStatus?.hasCodes ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5 min-w-0 flex-1">
                <p
                  className={`text-title-md font-semibold ${
                    isLowRemainingCodes
                      ? "text-on-amber-tint"
                      : "text-light-on-surface"
                  }`}
                >
                  {isLowRemainingCodes
                    ? "Low backup codes — regenerate soon"
                    : "Emergency codes ready"}
                </p>
                <p
                  className={`text-body-sm ${
                    isLowRemainingCodes
                      ? "text-on-amber-tint/90"
                      : "text-light-on-surface-muted"
                  }`}
                >
                  {recoveryStatus.generatedAt
                    ? `Generated ${formatShortDate(recoveryStatus.generatedAt)} • `
                    : ""}
                  Regenerating invalidates all previous unused codes.
                </p>
              </div>

              <div className="flex justify-end shrink-0">
                <ConfirmAction
                  compact
                  idleLabel="Regenerate codes"
                  confirmLabel="Confirm"
                  cancelLabel="Cancel"
                  busyLabel="Regenerating..."
                  variant="danger"
                  busy={generatingCodes}
                  ariaLabel="Regenerate backup codes"
                  onConfirm={handleGenerateCodes}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5 min-w-0 flex-1">
                <p className="text-title-md font-semibold text-light-on-surface">
                  Save 8 emergency backup codes
                </p>
                <p className="text-body-sm text-light-on-surface-muted">
                  Use a backup code to unlock your groups if you lose your phone
                  or passkeys.
                </p>
              </div>

              <div className="flex justify-end shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  loading={generatingCodes}
                  loadingText="Generating..."
                  onClick={() => void handleGenerateCodes()}
                  disabled={generatingCodes}
                  className="shrink-0 !min-h-[44px] md:!min-h-[36px] !px-3"
                >
                  <Icon name="shield" size={15} />
                  <span>Generate 8 codes</span>
                </Button>
              </div>
            </div>
          )}
        </Card>
      </section>

      {/* One-Time Reveal BottomSheet */}
      <BottomSheet
        isOpen={revealedCodes !== null}
        onClose={handleCloseRevealSheet}
        title="Save your backup codes"
        subtitle="Shown once — save these now"
        maxWidthClass="md:max-w-[480px]"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <div
            role="alert"
            className="rounded-xl bg-amber-tint border border-amber p-3 flex items-start gap-2.5 text-on-amber-tint"
          >
            <Icon name="warning" size={18} className="shrink-0 mt-0.5" />
            <p className="text-body-sm font-medium">
              Shown once — save these now. Each code works only once, and you
              cannot view them again after closing this sheet.
            </p>
          </div>

          {revealedCodes && (
            <div
              aria-label="Backup recovery codes"
              className="grid grid-cols-2 gap-2"
            >
              {revealedCodes.map((code, index) => (
                <div
                  key={`${index}-${code}`}
                  className="min-w-0 px-[clamp(0.5rem,2vw,0.75rem)] py-[clamp(0.5rem,2vw,0.625rem)] rounded-lg bg-alabaster border border-warm-stone font-mono text-[clamp(0.6875rem,0.6rem+0.4vw,0.875rem)] tracking-tight font-semibold text-light-on-surface tabular-mono text-center select-all"
                >
                  {code}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              variant="secondary"
              onClick={() => void handleCopyAllCodes()}
              className="flex-1 min-h-[48px]"
            >
              <Icon name={copiedCodes ? "check" : "content_copy"} size={16} />
              <span>{copiedCodes ? "Copied all" : "Copy all"}</span>
            </Button>
            <Button
              variant="secondary"
              onClick={handleDownloadCodes}
              className="flex-1 min-h-[48px]"
            >
              <Icon name="arrow_downward" size={16} />
              <span>Download .txt</span>
            </Button>
          </div>

          <Button
            variant="primary"
            onClick={handleCloseRevealSheet}
            className="w-full min-h-[48px]"
          >
            I&apos;ve saved my codes
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
