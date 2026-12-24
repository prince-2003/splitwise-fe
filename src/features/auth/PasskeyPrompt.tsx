import { useState } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { QUIET_LINK } from "@/features/auth/welcome/shared";
import { useWaysBack } from "@/features/auth/useAccountRecoveryQueries";
import {
  isPasskeyAlreadyRegisteredError,
  isPasskeyCancelledError,
  isPasskeySupported,
  registerDevicePasskey,
} from "@/lib/accountRecovery";
import { isSnoozed, snooze } from "@/lib/snooze";
import { useAppStore } from "@/store";

/**
 * Asks a signed-in account with nothing set up to add a passkey: after signing up, after joining, and
 * then once a week. Mount it per account, only on a trusted device.
 */
export function PasskeyPrompt({ userId, blocked }: { userId: string; blocked: boolean }) {
  const snoozeKey = `splitr_passkey_prompt_${userId}`;
  const busyElsewhere = useAppStore(
    (s) =>
      !!s.pendingJoinGroupId ||
      s.askAboutOldDevice ||
      !!s.emailSheet ||
      !!s.pendingClaim ||
      // The Devices page has its own "Add passkey".
      s.activeNav === "devices" ||
      s.activeNav === "account"
  );
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const pushToast = useAppStore((s) => s.pushToast);
  const [snoozed, setSnoozed] = useState(() => isSnoozed(snoozeKey));
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  /** The new passkey stays on this device, so it is no way back once the device is lost. */
  const [notSynced, setNotSynced] = useState(false);
  const wanted = !snoozed && isPasskeySupported();
  const waysBack = useWaysBack(wanted);
  const due =
    wanted && !blocked && !busyElsewhere && waysBack?.passkeys === 0 && waysBack.count === 0;

  const close = () => {
    snooze(snoozeKey);
    setSnoozed(true);
  };
  const openDevices = () => {
    close();
    setActiveNav("devices");
  };

  const add = async () => {
    setError("");
    if (!navigator.onLine) {
      setError("You're offline. Reconnect to add a passkey.");
      return;
    }
    setAdding(true);
    try {
      const { passkey } = await registerDevicePasskey(userId);
      if (passkey.backedUp) {
        close();
        pushToast("Passkey added to your account", "success");
      } else {
        setNotSynced(true);
      }
    } catch (err) {
      if (isPasskeyCancelledError(err)) return;
      setError(
        isPasskeyAlreadyRegisteredError(err)
          ? "This device already has a passkey for your account."
          : err instanceof Error
            ? err.message
            : "Could not add a passkey."
      );
    } finally {
      setAdding(false);
    }
  };

  return (
    <BottomSheet
      isOpen={!snoozed && (due || notSynced || adding)}
      onClose={close}
      title={notSynced ? "Add a recovery email too" : "Add a passkey"}
      maxWidthClass="md:max-w-[440px]"
    >
      <div className="p-4 sm:p-5 space-y-4">
        <p className="text-body-md text-light-on-surface">
          {notSynced
            ? "Your passkey was added, but it only works on this device. A recovery email gets you back in if you lose it."
            : "Sign in on a new device with your face, fingerprint or screen lock. Until you set something up, your email is the only way back in, and anyone who can read your inbox can get in too."}
        </p>
        {error && (
          <p role="alert" className="text-body-sm text-light-error">
            {error}
          </p>
        )}
        <div className="space-y-2">
          {notSynced ? (
            <Button variant="primary" onClick={openDevices} className="w-full min-h-tap-lg">
              Add recovery email
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={adding}
              loadingText="Adding..."
              disabled={adding}
              onClick={() => void add()}
              className="w-full min-h-tap-lg"
            >
              Add passkey
            </Button>
          )}
          <Button variant="secondary" disabled={adding} onClick={close} className="w-full min-h-tap-lg">
            Not now
          </Button>
        </div>
        {!notSynced && (
          <div className="text-center">
            <button type="button" disabled={adding} onClick={openDevices} className={QUIET_LINK}>
              Use backup codes or a recovery email instead
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
