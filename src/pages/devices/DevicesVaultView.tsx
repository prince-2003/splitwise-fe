import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "@/lib/api";
import {
  generateNonce,
  getAccountKeyKid,
  getCurrentGroupKeyKid,
  getDeviceLabel,
} from "@/lib/deviceAuth";
import { formatShortDate } from "@/domain/ledger/format";
import { getActiveVerifiedToken, useAppStore } from "@/store";
import type { Group, LinkedDevice } from "@/domain/types";
import { AccountPairingCard } from "@/features/devices/AccountPairingCard";
import { SecurityRecoverySections } from "@/pages/devices/SecurityRecoverySections";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmAction } from "@/components/ConfirmAction";
import { Icon } from "@/components/Icon";
import { LedgerSkeletonRows } from "@/components/Skeleton";
import { LIST_SPRING, staggerDelay } from "@/components/motion";
import { SettingsRow, SettingsSection } from "@/components/SettingsList";

export { AccountPairingCard, type AccountPairingCardProps } from "@/features/devices/AccountPairingCard";

export interface DevicesVaultViewProps {
  hasTrustedAccountAccess: boolean;
  devices: LinkedDevice[];
  loading: boolean;
  fetching?: boolean;
  pairingRefreshKey?: number;
  onRefreshDevices?: () => void | Promise<unknown>;
  groups?: Group[];
}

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
  pairingRefreshKey = 0,
  onRefreshDevices,
  groups = [],
}: DevicesVaultViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const revokeAccountDevice = useAppStore((s) => s.revokeAccountDevice);
  const pushToast = useAppStore((s) => s.pushToast);

  const [currentKid, setCurrentKid] = useState<string | null>(null);
  const [revokingKid, setRevokingKid] = useState<string | null>(null);
  const [showRemovedNote, setShowRemovedNote] = useState(false);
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

  const iosUnpinned = detectIosUnpinned();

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
            Devices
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
      </div>
    );
  }

  const handleRevoke = async (kid: string) => {
    setRevokingKid(kid);
    try {
      await revokeAccountDevice(kid);
      setShowRemovedNote(true);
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

  const handleTogglePush = async () => {
    if (!currentUser || pushBusy || !pushSupported || iosUnpinned) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast("You're offline. Reconnect to update push reminders.", "error");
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

  return (
    <div className="space-y-6">
      <h1 className="text-headline-lg font-bold text-light-on-surface">
        Devices
      </h1>

      {/* Security: devices, sign in elsewhere, passkeys, backup codes, recovery email */}
      <SettingsSection
        title="Signed-in devices"
        titleId="devices-heading"
        action={
          devices.length >= 4 ? (
            <span className="text-label-sm text-light-on-surface-muted">
              {devices.length} of 5
            </span>
          ) : undefined
        }
      >
        {loading && devices.length === 0 ? (
          <div className="p-4">
            <LedgerSkeletonRows count={2} />
          </div>
        ) : devices.length === 0 ? (
          <p className="px-4 py-3.5 text-body-sm text-light-on-surface-muted">
            No linked devices found.
          </p>
        ) : (
          <AnimatePresence initial={false}>
            {devices.map((rawDevice, idx) => {
              const d = rawDevice as ExtendedDevice;
              const isCurrent =
                !!currentKid &&
                (currentKid === d.kid || currentKid === d.legacyKid);

              const subtitleParts: string[] = [];
              if (isCurrent) subtitleParts.push("This device");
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
                  <SettingsRow
                    icon={<Icon name="devices" size={18} />}
                    title={<span className="block truncate">{d.label}</span>}
                    description={
                      <span
                        className={isCurrent ? "text-light-success font-medium" : undefined}
                      >
                        {subtitleParts.length > 0
                          ? subtitleParts.join(" · ")
                          : "Signed-in browser"}
                      </span>
                    }
                    trailing={
                      !isCurrent ? (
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
                      ) : undefined
                    }
                  />
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
        {/* Desktop shows the pairing card in the right inspector. */}
        <div className="md:hidden">
          <AccountPairingCard refreshTrigger={pairingRefreshKey} embedded />
        </div>
      </SettingsSection>

      {showRemovedNote && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl bg-amber-tint/40 border border-amber/30 px-3.5 py-3 text-body-sm text-light-on-surface"
        >
          <p className="flex-1">
            Device removed. If someone else has it, check the passkeys and
            backup codes below too: they can still sign in with a passkey or
            backup code saved on it.
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowRemovedNote(false)}
          >
            Got it
          </Button>
        </div>
      )}

      <SecurityRecoverySections
        hasTrustedAccountAccess={hasTrustedAccountAccess}
      />

      {/* Notifications */}
      <SettingsSection title="Notifications" titleId="push-reminders-heading">
        <SettingsRow
          icon={<Icon name="notifications" size={18} />}
          title="Push notifications"
          description={
            iosUnpinned
              ? "Add Splitr to your Home Screen to get these."
              : !pushSupported
                ? "Not supported in this browser. In-app reminders still work."
                : notificationPermission === "denied"
                  ? "Blocked for this site. Allow notifications in your browser's site settings, then reload."
                  : "Payment reminders and changes that involve you. Amounts stay hidden."
          }
          trailing={
            !iosUnpinned && pushSupported && notificationPermission !== "denied" ? (
              <Button
                type="button"
                variant={pushSubscribed ? "ghost" : "secondary"}
                size="sm"
                loading={pushBusy}
                loadingText={pushSubscribed ? "Turning off..." : "Turning on..."}
                aria-label={pushSubscribed ? "Disable push" : "Enable push reminders"}
                onClick={() => void handleTogglePush()}
                className="!px-3.5"
              >
                {pushSubscribed ? "Disable" : "Enable"}
              </Button>
            ) : undefined
          }
        />
      </SettingsSection>
    </div>
  );
}
