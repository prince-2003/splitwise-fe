import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "@/core/apiClient";
import {
  generateNonce,
  getAccountKeyKid,
  getCurrentGroupKeyKid,
  getDeviceLabel,
} from "@/core/deviceAuth";
import { formatShortDate } from "@/core/ledger";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { getActiveVerifiedToken, useAppStore } from "@/core/store";
import type { Group, LinkedDevice } from "@/core/types";
import {
  AccountPairingCard,
  InfoDisclosure,
  InfoToggleButton,
} from "@/features/devices/AccountPairingCard";
import { EmailVerificationBanner } from "@/features/banners/EmailVerificationBanner";
import { PendingSignInRequests } from "@/features/devices/PendingSignInRequests";
import { SecurityRecoverySections } from "@/features/devices/SecurityRecoverySections";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { Icon } from "@/ui/Icon";
import { LedgerSkeletonRows } from "@/ui/Skeleton";
import { LIST_SPRING, staggerDelay } from "@/ui/motion";

export { AccountPairingCard, type AccountPairingCardProps } from "@/features/devices/AccountPairingCard";

export interface DevicesVaultViewProps {
  hasTrustedAccountAccess: boolean;
  devices: LinkedDevice[];
  loading: boolean;
  fetching?: boolean;
  pairingRefreshKey?: number;
  onRefreshDevices?: () => void | Promise<unknown>;
  groups?: Group[];
  onOpenDeleteAccount?: () => void;
}

const LazyDeleteAccountModal = lazy(() =>
  import("@/features/modals/DeleteAccountModal").then((m) => ({
    default: m.DeleteAccountModal,
  }))
);

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectIosUnpinned(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") {
    return false;
  }
  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isStandalone =
    Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches) ||
    Boolean((navigator as { standalone?: boolean }).standalone === true);
  return !isStandalone;
}

type ExtendedDevice = LinkedDevice & {
  legacyKid?: string;
  groupCount?: number;
};

/** Turns browser push errors into something a person can act on. */
function describePushSubscribeError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  const message = err instanceof Error ? err.message : "";
  const isBrave =
    typeof navigator !== "undefined" &&
    Boolean((navigator as Navigator & { brave?: unknown }).brave);
  if (name === "NotAllowedError") {
    return "Notifications are blocked for this site. Click the icon left of the address bar → Notifications → Allow, then try again.";
  }
  if (name === "AbortError" || /push service/i.test(message)) {
    return isBrave
      ? "Brave has push turned off. Open brave://settings/privacy, turn on \"Use Google services for push messaging\", restart Brave and try again."
      : "This browser's push service isn't available right now (it may be turned off by the browser or a privacy extension). Try again, or use Chrome, Edge or Firefox.";
  }
  return message || "Could not turn on push reminders in this browser.";
}

export function DevicesVaultView({
  hasTrustedAccountAccess,
  devices,
  loading,
  fetching = false,
  pairingRefreshKey = 0,
  onRefreshDevices,
  groups = [],
  onOpenDeleteAccount,
}: DevicesVaultViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const revokeAccountDevice = useAppStore((s) => s.revokeAccountDevice);
  const updateMyUpiId = useAppStore((s) => s.updateMyUpiId);
  const exportMyData = useAppStore((s) => s.exportMyData);
  const pushToast = useAppStore((s) => s.pushToast);

  const [currentKid, setCurrentKid] = useState<string | null>(null);
  const [revokingKid, setRevokingKid] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [devicesInfoOpen, setDevicesInfoOpen] = useState(false);
  const [upiInput, setUpiInput] = useState(currentUser?.upiId ?? "");
  const [savingUpi, setSavingUpi] = useState(false);
  const [upiError, setUpiError] = useState("");
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushSupported] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return false;
    }
    return (
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window
    );
  });
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }
    return Notification.permission;
  });
  const [exportingData, setExportingData] = useState(false);
  const [localDeleteOpen, setLocalDeleteOpen] = useState(false);

  const iosUnpinned = detectIosUnpinned();

  useEffect(() => {
    setUpiInput(currentUser?.upiId ?? "");
  }, [currentUser?.upiId]);

  useEffect(() => {
    if (
      !hasTrustedAccountAccess ||
      !pushSupported ||
      iosUnpinned ||
      typeof navigator === "undefined" ||
      !navigator.serviceWorker?.ready
    ) {
      return;
    }
    let active = true;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager?.getSubscription?.())
      .then((sub) => {
        if (active) setPushSubscribed(Boolean(sub));
      })
      .catch(() => {
        // Ignore unavailable service worker in dev/test
      });
    return () => {
      active = false;
    };
  }, [hasTrustedAccountAccess, pushSupported, iosUnpinned]);

  const isRefreshing = refreshing || fetching;

  useEffect(() => {
    if (!hasTrustedAccountAccess || !currentUser) return;

    let active = true;
    getAccountKeyKid().then((accKid) => {
      if (accKid) {
        if (active) setCurrentKid(accKid);
        return;
      }
      const proofEntry = getActiveVerifiedToken(groups, tokens, currentUser.id);
      if (proofEntry) {
        getCurrentGroupKeyKid(proofEntry[0]).then((kid) => {
          if (active) setCurrentKid(kid);
        });
      }
    });

    return () => {
      active = false;
    };
  }, [hasTrustedAccountAccess, currentUser, groups, tokens]);

  // Strict guard: never call fetchAccountDevices or generateAccountLinkUrl on untrusted / group-only browsers
  if (!hasTrustedAccountAccess) {
    return (
      <div className="space-y-4">
        <header>
          <h1 className="text-headline-lg font-bold text-light-on-surface">
            Trusted devices
          </h1>
        </header>
        <Card variant="elevated" padding="lg" className="py-10 px-5 text-center space-y-3">
          <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
            <Icon name="lock" size={20} />
          </div>
          <p className="text-title-md font-semibold text-light-on-surface max-w-md mx-auto">
            Confirm this device from one of your other signed-in devices to
            manage your trusted devices and security.
          </p>
        </Card>
        <EmailVerificationBanner placement="settings" />
      </div>
    );
  }

  const handleRefresh = async () => {
    if (!onRefreshDevices || isRefreshing) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast("You are offline — connect to refresh devices", "info");
      return;
    }
    setRefreshing(true);
    try {
      await Promise.all([
        onRefreshDevices(),
        currentUser?.id
          ? queryClient.invalidateQueries({
              queryKey: queryKeys.accountPasskeys(currentUser.id),
              exact: true,
            })
          : Promise.resolve(),
        currentUser?.id
          ? queryClient.invalidateQueries({
              queryKey: queryKeys.accountRecoveryCodes(currentUser.id),
              exact: true,
            })
          : Promise.resolve(),
      ]);
      pushToast("Linked devices refreshed", "info");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not refresh devices",
        "error"
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleRevoke = async (kid: string) => {
    setRevokingKid(kid);
    try {
      await revokeAccountDevice(kid);
      await onRefreshDevices?.();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not revoke device",
        "error"
      );
    } finally {
      setRevokingKid(null);
    }
  };

  const handleSaveUpi = async (e: FormEvent) => {
    e.preventDefault();
    if (savingUpi) return;
    setUpiError("");
    const trimmed = upiInput.trim();
    if (trimmed && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(trimmed)) {
      setUpiError("Enter a valid UPI ID (e.g. name@okaxis).");
      return;
    }
    setSavingUpi(true);
    try {
      await updateMyUpiId(trimmed || null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save UPI ID.";
      setUpiError(msg);
      pushToast(msg, "error");
    } finally {
      setSavingUpi(false);
    }
  };

  const handleTogglePush = async () => {
    if (!currentUser || pushBusy || !pushSupported || iosUnpinned) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast("You are offline — reconnect to update push reminders.", "error");
      return;
    }
    setPushBusy(true);
    try {
      if (typeof navigator.serviceWorker.getRegistration === "function") {
        const activeReg = await navigator.serviceWorker.getRegistration();
        if (!activeReg) {
          throw new Error(
            "Service worker is not ready yet. Reload or install the app to enable push reminders."
          );
        }
      }
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) =>
          window.setTimeout(
            () =>
              reject(
                new Error(
                  "Push service worker timed out. Please reload and try again."
                )
              ),
            6000
          )
        ),
      ]);
      const existingSub = await reg.pushManager.getSubscription();
      if (pushSubscribed || existingSub) {
        if (existingSub) {
          const endpoint = existingSub.endpoint;
          await existingSub.unsubscribe();
          await api.unsubscribePush(endpoint, currentUser.id, generateNonce());
        }
        setPushSubscribed(false);
        pushToast("Push reminders disabled", "info");
        return;
      }

      const perm =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm !== "granted") {
        pushToast(
          perm === "denied"
            ? "Notifications are blocked for this site. Click the icon left of the address bar → Notifications → Allow, then try again."
            : "The browser didn't allow notifications (the prompt was dismissed or hidden). Click the icon left of the address bar → Notifications → Allow, then try again.",
          "info"
        );
        return;
      }

      const vapid = await api.getVapidKey();
      if (!vapid.enabled || !vapid.publicKey) {
        pushToast(
          "Push notifications are not configured on this server yet. In-app reminders still work.",
          "info"
        );
        return;
      }
      const subscribeOptions = {
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
      };
      let sub: PushSubscription;
      try {
        sub = await reg.pushManager.subscribe(subscribeOptions);
      } catch (err) {
        // A leftover subscription made with an older server key blocks a new one.
        if (err instanceof DOMException && err.name === "InvalidStateError") {
          await (await reg.pushManager.getSubscription())?.unsubscribe();
          sub = await reg.pushManager.subscribe(subscribeOptions);
        } else {
          throw new Error(describePushSubscribeError(err));
        }
      }
      await api.subscribePush(
        sub.toJSON(),
        currentUser.id,
        generateNonce(),
        getDeviceLabel()
      );
      setPushSubscribed(true);
      pushToast("Push reminders enabled", "success");
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : "Could not update push reminder settings.",
        "error"
      );
    } finally {
      setPushBusy(false);
    }
  };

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

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <h1 className="text-headline-lg font-bold text-light-on-surface min-w-0 truncate">
              Trusted devices (
              <span className="tabular-mono">{devices.length}/5</span>)
            </h1>
            <InfoToggleButton
              open={devicesInfoOpen}
              onToggle={() => setDevicesInfoOpen((prev) => !prev)}
              label="About trusted devices"
            />
          </div>

          {onRefreshDevices && (
            <Button
              variant="secondary"
              size="sm"
              loading={isRefreshing}
              loadingText="Refreshing..."
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              className="shrink-0 !min-h-[44px] md:!min-h-[36px] !px-3"
            >
              <Icon
                name="refresh"
                size={15}
                className={isRefreshing ? "motion-safe:animate-spin" : ""}
              />
              <span>Refresh</span>
            </Button>
          )}
        </div>
        <InfoDisclosure open={devicesInfoOpen}>
          Account protected • Browsers and phones signed in to your Splitr
        </InfoDisclosure>
      </header>

      {/* Mobile-only Obsidian "Link another device" Card (< 768px); desktop lives in RightInspector */}
      <div className="md:hidden">
        <AccountPairingCard refreshTrigger={pairingRefreshKey} />
      </div>

      <EmailVerificationBanner placement="settings" />

      <PendingSignInRequests />

      {/* UPI ID Settings */}
      <section aria-labelledby="upi-settings-heading" className="space-y-2.5">
        <h2
          id="upi-settings-heading"
          className="text-headline-md font-semibold text-light-on-surface"
        >
          Your UPI ID
        </h2>
        <Card variant="elevated" padding="md" className="p-4 space-y-2.5">
          <p className="text-body-sm text-light-on-surface-muted">
            Save your UPI VPA so friends can copy it in one tap when settling up
            with you.
          </p>
          <form
            onSubmit={(e) => void handleSaveUpi(e)}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <label htmlFor="my-upi-id" className="sr-only">
              Your UPI ID
            </label>
            <input
              id="my-upi-id"
              type="text"
              value={upiInput}
              onChange={(e) => setUpiInput(e.target.value)}
              placeholder="e.g. ananya@okaxis"
              className="min-h-[44px] flex-1 min-w-0 px-3.5 rounded-lg bg-alabaster border border-light-outline-input font-mono text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
            />
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={savingUpi}
                loadingText="Saving..."
                className="min-h-[44px] sm:min-h-[40px]"
              >
                Save UPI ID
              </Button>
              {currentUser?.upiId && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={savingUpi}
                  onClick={async () => {
                    if (savingUpi) return;
                    setUpiError("");
                    setSavingUpi(true);
                    try {
                      await updateMyUpiId(null);
                      setUpiInput("");
                    } catch (err) {
                      const msg =
                        err instanceof Error
                          ? err.message
                          : "Could not remove UPI ID";
                      setUpiError(msg);
                      pushToast(msg, "error");
                    } finally {
                      setSavingUpi(false);
                    }
                  }}
                  className="min-h-[44px] sm:min-h-[40px]"
                >
                  Clear
                </Button>
              )}
            </div>
          </form>
          {upiError && (
            <p role="alert" className="text-body-sm text-light-error">
              {upiError}
            </p>
          )}
        </Card>
      </section>

      {/* Linked devices list */}
      <section aria-label="Linked devices list" className="space-y-3">

        {loading && devices.length === 0 ? (
          <LedgerSkeletonRows count={2} />
        ) : devices.length === 0 ? (
          <Card variant="elevated" padding="lg" className="py-8 text-center">
            <p className="text-body-sm text-light-on-surface-muted">
              No linked devices found.
            </p>
          </Card>
        ) : (
          <Card
            variant="elevated"
            padding="none"
            className="divide-y divide-warm-stone overflow-hidden"
          >
            <AnimatePresence initial={false}>
              {devices.map((rawDevice, idx) => {
                const d = rawDevice as ExtendedDevice;
                const isCurrent =
                  !!currentKid &&
                  (currentKid === d.kid || currentKid === d.legacyKid);

                const subtitleParts: string[] = [];
                if (typeof d.groupCount === "number" && d.groupCount > 0) {
                  subtitleParts.push(
                    `${d.groupCount} ${d.groupCount === 1 ? "group" : "groups"}`
                  );
                }
                if (d.addedAt) {
                  subtitleParts.push(formatShortDate(d.addedAt));
                }

                return (
                  <motion.div
                    key={d.kid}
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
                            name="devices"
                            size={20}
                            className="text-light-on-surface"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-title-md font-semibold text-light-on-surface min-w-0 flex-1 truncate">
                              {d.label}
                            </p>
                            {isCurrent && (
                              <Badge
                                variant="emerald"
                                size="sm"
                                className="shrink-0"
                              >
                                This device
                              </Badge>
                            )}
                          </div>
                          <p
                            className={`text-body-sm truncate ${
                              isCurrent
                                ? "text-light-success"
                                : "text-light-on-surface-muted"
                            }`}
                          >
                            {isCurrent
                              ? subtitleParts.length > 0
                                ? `Active now • ${subtitleParts.join(" • ")}`
                                : "Active now"
                              : subtitleParts.length > 0
                                ? subtitleParts.join(" • ")
                                : "Signed-in browser"}
                          </p>
                        </div>
                      </div>

                      {!isCurrent && (
                        <div className="shrink-0">
                          <ConfirmAction
                            compact
                            idleLabel="Remove"
                            confirmLabel="Confirm"
                            cancelLabel="Cancel"
                            busyLabel="Removing..."
                            variant="danger"
                            busy={revokingKid === d.kid}
                            ariaLabel={`Remove ${d.label}`}
                            onConfirm={() => handleRevoke(d.kid)}
                          />
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </Card>
        )}
      </section>

      <SecurityRecoverySections
        hasTrustedAccountAccess={hasTrustedAccountAccess}
      />

      {/* Push Reminders (Opt-In) */}
      <section aria-labelledby="push-reminders-heading" className="space-y-3">
        <h2
          id="push-reminders-heading"
          className="text-headline-md font-semibold text-light-on-surface"
        >
          Notifications
        </h2>
        <Card
          variant="elevated"
          padding="lg"
          className="p-[clamp(0.875rem,3vw,1.25rem)]"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center shrink-0 text-light-on-surface">
                <Icon name="notifications" size={18} />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-title-md font-semibold text-light-on-surface">
                  Push Reminders
                </p>
                <p className="text-body-sm text-light-on-surface-muted">
                  {iosUnpinned
                    ? "Add Splitr to Home Screen to enable push reminders (in-app reminders always work)."
                    : !pushSupported
                      ? "Push reminders are not supported in this browser (in-app reminders always work)."
                      : notificationPermission === "denied"
                        ? "Notifications are blocked for this site. Click the icon left of the address bar → Notifications → Allow, then reload. In-app reminders still work."
                        : "Get notified on this device when a friend sends a payment reminder. Amounts are never shown on lock screens."}
                </p>
              </div>
            </div>

            {!iosUnpinned && pushSupported && notificationPermission !== "denied" && (
              <Button
                type="button"
                variant={pushSubscribed ? "secondary" : "primary"}
                size="sm"
                loading={pushBusy}
                loadingText={pushSubscribed ? "Disabling..." : "Enabling..."}
                onClick={() => void handleTogglePush()}
                className="shrink-0 !min-h-[40px] !px-4"
              >
                {pushSubscribed ? "Disable push" : "Enable push reminders"}
              </Button>
            )}
          </div>
        </Card>
      </section>

      {/* Privacy & Data (GDPR Export & Account Erasure) */}
      <section aria-labelledby="privacy-data-heading" className="space-y-3">
        <h2
          id="privacy-data-heading"
          className="text-headline-md font-semibold text-light-on-surface"
        >
          Privacy &amp; Data
        </h2>
        <Card
          variant="elevated"
          padding="lg"
          className="p-[clamp(0.875rem,3vw,1.25rem)] space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-title-md font-semibold text-light-on-surface">
                Export your Splitr data
              </p>
              <p className="text-body-sm text-light-on-surface-muted">
                Download a JSON copy of your profile, groups, expenses, and
                settlements.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={exportingData}
              loadingText="Downloading..."
              onClick={() => void handleExportData()}
              className="shrink-0 !min-h-[40px] !px-3.5"
            >
              <Icon name="download" size={15} />
              <span>Download my data (JSON)</span>
            </Button>
          </div>

          <div className="pt-3 border-t border-warm-stone flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-title-md font-semibold text-light-on-surface">
                Delete account
              </p>
              <p className="text-body-sm text-light-on-surface-muted">
                Erase personal details, devices, and passkeys while preserving
                co-member ledger math.
              </p>
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() =>
                onOpenDeleteAccount
                  ? onOpenDeleteAccount()
                  : setLocalDeleteOpen(true)
              }
              className="shrink-0 !min-h-[40px] !px-3.5"
            >
              <Icon name="delete" size={15} />
              <span>Delete account</span>
            </Button>
          </div>

          <p className="pt-3 border-t border-warm-stone text-body-sm text-light-on-surface-muted">
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm"
            >
              Privacy Policy
            </a>
            <span aria-hidden="true"> · </span>
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm"
            >
              Terms of Service
            </a>
          </p>
        </Card>
      </section>

      {!onOpenDeleteAccount && localDeleteOpen && (
        <Suspense fallback={null}>
          <LazyDeleteAccountModal
            isOpen={localDeleteOpen}
            onClose={() => setLocalDeleteOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
