import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, describeEmailError, getEmailErrorCode, type NewWayInProof } from "@/lib/api";
import { copyToClipboard } from "@/lib/clipboard";
import { generateNonce } from "@/lib/deviceAuth";
import { formatShortDate } from "@/domain/ledger/format";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { useAppStore } from "@/store";
import { AccountChangeCode } from "@/features/auth/AccountChangeCode";
import { RecoveryEmailForm } from "@/features/auth/RecoveryEmailForm";
import {
  useAccountPasskeysQuery,
  useAccountRecoveryCodesStatusQuery,
  useAccountRecoveryEmailQuery,
} from "@/features/auth/useAccountRecoveryQueries";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { ConfirmAction } from "@/components/ConfirmAction";
import { Icon } from "@/components/Icon";
import { LIST_SPRING, staggerDelay } from "@/components/motion";
import { LedgerSkeletonRows } from "@/components/Skeleton";
import { SettingsRow, SettingsSection } from "@/components/SettingsList";
import {
  downloadRecoveryCodesTxt,
  generateBackupRecoveryCodes,
  isPasskeyAlreadyRegisteredError,
  isPasskeyCancelledError,
  isPasskeySupported,
  needsNewWayInProof,
  registerDevicePasskey,
  removeDevicePasskey,
  startPasskeyRegistration,
  type PasskeyRegistration,
} from "@/lib/accountRecovery";
import { ConfirmNewWayInSheet, type NewWayIn } from "@/pages/devices/ConfirmNewWayInSheet";

export interface SecurityRecoverySectionsProps {
  hasTrustedAccountAccess: boolean;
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
  /** The change the server wants confirmed first. */
  const [confirming, setConfirming] = useState<NewWayIn | null>(null);
  /** Confirmed: the new passkey only needs a tap. Browsers refuse a second passkey dialog without one. */
  const [registration, setRegistration] = useState<PasskeyRegistration | undefined>();
  const stopConfirming = () => {
    setConfirming(null);
    setRegistration(undefined);
  };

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
      pushToast("You're offline. Reconnect to add a passkey.", "error");
      return;
    }
    setAddingPasskey(true);
    try {
      await registerDevicePasskey(currentUser.id, registration);
      stopConfirming();
      pushToast("Passkey added to your account", "success");
    } catch (err) {
      if (isPasskeyCancelledError(err)) {
        return;
      }
      if (needsNewWayInProof(err)) {
        setConfirming("add_passkey");
        return;
      }
      stopConfirming();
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
      pushToast("You're offline. Reconnect to remove a passkey.", "error");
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

  const revealNewCodes = async (proof?: NewWayInProof) => {
    const res = await generateBackupRecoveryCodes(currentUser.id, proof);
    setCopiedCodes(false);
    setRevealedCodes(res.codes);
  };

  const handleProof = async (proof: NewWayInProof) => {
    if (confirming === "add_passkey") {
      setRegistration(await startPasskeyRegistration(currentUser.id, proof));
    } else {
      await revealNewCodes(proof);
      stopConfirming();
    }
  };

  const handleGenerateCodes = async () => {
    if (generatingCodes) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast(
        "You're offline. Reconnect to generate recovery codes.",
        "error"
      );
      return;
    }
    setGeneratingCodes(true);
    try {
      await revealNewCodes();
    } catch (err) {
      if (needsNewWayInProof(err)) {
        setConfirming("new_backup_codes");
        return;
      }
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
      <SettingsSection title="Sign-in & recovery" titleId="recovery-heading">
        {/* Passkeys */}
        <section aria-label="Passkeys">
          <SettingsRow
            icon={<Icon name="key" size={18} />}
            title="Passkeys"
            description={
              !passkeySupported
                ? "Not supported in this browser. Use backup codes instead."
                : passkeys.length === 0 && !passkeysQuery.isLoading
                  ? "Sign in with Face ID, Touch ID or Windows Hello."
                  : passkeyLimitReached
                    ? `You've reached the limit of ${passkeyMax}.`
                    : undefined
            }
            trailing={
              passkeySupported ? (
                <Button
                  variant="secondary"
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
                  className="!px-3.5"
                >
                  Add passkey
                </Button>
              ) : undefined
            }
          />
          {passkeysQuery.isLoading && passkeys.length === 0 ? (
            <div className="px-4 pb-3.5">
              <LedgerSkeletonRows count={1} />
            </div>
          ) : passkeys.length > 0 ? (
            <ul className="pl-4 sm:pl-16 pr-4 pb-2 divide-y divide-warm-stone">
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
                    <motion.li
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
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-body-sm font-semibold text-light-on-surface truncate">
                          {pk.label || "Passkey"}
                        </p>
                        <p className="text-label-sm text-light-on-surface-muted truncate">
                          <span>{pk.backedUp ? "Synced" : "Device-only"}</span>
                          {dateParts.length > 0 ? ` · ${dateParts.join(" · ")}` : ""}
                        </p>
                      </div>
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
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          ) : null}
        </section>

        {/* Backup codes */}
        <section aria-label="Backup codes">
          <SettingsRow
            icon={<Icon name="shield" size={18} />}
            title="Backup codes"
            description={
              recoveryStatusQuery.isLoading && !recoveryStatus ? (
                "Checking..."
              ) : recoveryStatus?.hasCodes ? (
                <span className="block space-y-0.5">
                  <span
                    className={`block ${
                      isLowRemainingCodes ? "text-on-amber-tint font-semibold" : ""
                    }`}
                  >
                    <span>
                      {recoveryStatus.remainingCount} of {recoveryStatus.totalCount}{" "}
                      remaining
                    </span>
                    {isLowRemainingCodes ? " · Low backup codes: regenerate soon" : ""}
                  </span>
                  <span className="block">
                    Regenerating invalidates all previous unused codes.
                  </span>
                </span>
              ) : (
                "8 one-time codes in case you lose this device."
              )
            }
            trailing={
              recoveryStatus?.hasCodes ? (
                <ConfirmAction
                  compact
                  variant="neutral"
                  idleLabel="Regenerate"
                  confirmLabel="Confirm"
                  cancelLabel="Cancel"
                  busyLabel="Regenerating..."
                  busy={generatingCodes}
                  ariaLabel="Regenerate backup codes"
                  onConfirm={handleGenerateCodes}
                />
              ) : recoveryStatusQuery.isLoading && !recoveryStatus ? undefined : (
                <Button
                  variant="primary"
                  size="sm"
                  loading={generatingCodes}
                  loadingText="Generating..."
                  onClick={() => void handleGenerateCodes()}
                  disabled={generatingCodes}
                  className="!px-3.5"
                >
                  Generate codes
                </Button>
              )
            }
          />
        </section>

        <RecoveryEmailRow userId={currentUser.id} />
      </SettingsSection>

      <ConfirmNewWayInSheet
        action={confirming}
        userId={currentUser.id}
        hasPasskey={passkeySupported && passkeyCount > 0}
        onProof={handleProof}
        onClose={stopConfirming}
      >
        {registration && (
          <Button
            variant="primary"
            loading={addingPasskey}
            loadingText="Adding..."
            disabled={addingPasskey}
            onClick={() => void handleAddPasskey()}
            className="w-full min-h-tap-lg"
          >
            Create passkey
          </Button>
        )}
      </ConfirmNewWayInSheet>

      {/* One-Time Reveal BottomSheet */}
      <BottomSheet
        isOpen={revealedCodes !== null}
        onClose={handleCloseRevealSheet}
        title="Save your backup codes"
        maxWidthClass="md:max-w-[480px]"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p
            role="alert"
            className="rounded-xl bg-amber-tint px-3.5 py-2.5 text-body-sm font-medium text-on-amber-tint"
          >
            You won&apos;t see these again. Each code works once.
          </p>

          {revealedCodes && (
            <div
              aria-label="Backup recovery codes"
              className="grid grid-cols-2 gap-2"
            >
              {revealedCodes.map((code, index) => (
                <div
                  key={`${index}-${code}`}
                  className="min-w-0 px-2 py-2.5 rounded-lg bg-light-surface-subtle font-mono text-mono-md tracking-tight font-semibold text-light-on-surface text-center select-all"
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
              className="flex-1"
            >
              <Icon name={copiedCodes ? "check" : "content_copy"} size={16} />
              <span>{copiedCodes ? "Copied all" : "Copy all"}</span>
            </Button>
            <Button
              variant="secondary"
              onClick={handleDownloadCodes}
              className="flex-1"
            >
              <Icon name="arrow_downward" size={16} />
              <span>Download .txt</span>
            </Button>
          </div>

          <Button
            variant="primary"
            onClick={handleCloseRevealSheet}
            className="w-full"
          >
            I&apos;ve saved my codes
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}

function RecoveryEmailRow({ userId }: { userId: string }) {
  const pushToast = useAppStore((s) => s.pushToast);
  const query = useAccountRecoveryEmailQuery(true);
  const [sheet, setSheet] = useState<"add" | "change" | "remove" | null>(null);
  /** Allows one change of an existing address. Memory only, like the code itself. */
  const [proof, setProof] = useState<string | undefined>();
  const status = query.data;
  const store = (next: Awaited<ReturnType<typeof api.getRecoveryEmail>>) =>
    queryClient.setQueryData(queryKeys.accountRecoveryEmail(userId), next);

  const close = () => {
    setSheet(null);
    setProof(undefined);
  };
  /** When the approval has run out, says so and goes back to the step that gets a new one. */
  const withProof = async <T,>(change: Promise<T>): Promise<T> => {
    try {
      return await change;
    } catch (err) {
      if (proof && getEmailErrorCode(err) === "EMAIL_PROOF_INVALID") {
        setProof(undefined);
        pushToast(describeEmailError(err), "error");
      }
      throw err;
    }
  };

  return (
    <section aria-label="Recovery email">
      <SettingsRow
        icon={<Icon name="lock_open" size={18} />}
        title="Recovery email"
        description={
          status?.maskedEmail ? (
            <span className="block space-y-0.5">
              <span className="block break-all">{status.maskedEmail}</span>
              {status.addedAt && (
                <span className="block">Added {formatShortDate(status.addedAt)}</span>
              )}
            </span>
          ) : status ? (
            "A second inbox that helps you sign in if you lose your devices."
          ) : query.isError ? (
            "Couldn't check your recovery email."
          ) : (
            "Checking..."
          )
        }
        trailing={
          status ? (
            status.maskedEmail ? (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Change recovery email"
                  onClick={() => setSheet("change")}
                  className="!px-3.5"
                >
                  Change
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Remove recovery email"
                  onClick={() => setSheet("remove")}
                  className="!px-3.5 !text-light-error"
                >
                  Remove
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                aria-label="Add email for account recovery"
                onClick={() => setSheet("add")}
                className="!px-3.5"
              >
                Add email
              </Button>
            )
          ) : query.isError ? (
            <Button
              variant="secondary"
              size="sm"
              aria-label="Check recovery email again"
              loading={query.isFetching}
              loadingText="Checking..."
              onClick={() => void query.refetch()}
              className="!px-3.5"
            >
              Try again
            </Button>
          ) : undefined
        }
      />

      <BottomSheet
        isOpen={!!sheet}
        onClose={close}
        title={
          sheet === "remove"
            ? "Remove recovery email"
            : sheet === "change"
              ? "Change recovery email"
              : "Add a recovery email"
        }
        subtitle={
          sheet === "add" || proof
            ? "We send a code to confirm it."
            : "First, a code to confirm it's you."
        }
        maxWidthClass="md:max-w-[440px]"
      >
        <div className="p-4 sm:p-5">
          {sheet === "remove" ? (
            <AccountChangeCode
              action="change_recovery"
              consequence="Entering it removes your recovery email."
              finishingText="Removing your recovery email..."
              finish={async (token) => {
                store(await api.removeRecoveryEmail(token, userId, generateNonce()));
              }}
              onDone={() => {
                close();
                pushToast("Recovery email removed", "info");
              }}
            />
          ) : sheet === "change" && !proof ? (
            <AccountChangeCode
              action="change_recovery"
              consequence="Next, you enter the new address."
              finishingText="Code accepted."
              finish={async (token) => setProof(token)}
              onDone={() => {}}
            />
          ) : sheet ? (
            <RecoveryEmailForm
              intro="If you lose your devices, a code sent to this address signs you in, even without your main email. Use a different inbox that only you can read."
              request={(address) =>
                withProof(
                  api.requestRecoveryEmailCode(
                    { email: address, emailProofToken: proof },
                    userId,
                    generateNonce()
                  )
                )
              }
              verify={async (address, code) => {
                // The code itself saves the address, so a wrong one is reported on the code step.
                store(
                  await withProof(
                    api.setRecoveryEmail(
                      { email: address, code, emailProofToken: proof },
                      userId,
                      generateNonce()
                    )
                  )
                );
                return "saved";
              }}
              finishingText="Recovery email saved."
              onDone={() => {
                close();
                pushToast("Recovery email saved", "success");
              }}
            />
          ) : null}
        </div>
      </BottomSheet>
    </section>
  );
}
