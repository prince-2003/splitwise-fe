import { useEffect, useRef, useState } from "react";
import { useAppStore } from "@/store";
import { Icon } from "@/components/Icon";
import { haptic } from "@/components/haptics";

export interface SwitchAccountControlProps {
  /** "compact" for the desktop sidebar popover, "sheet" for the mobile sheet. */
  variant: "compact" | "sheet";
  /** Called after the user leaves the account. */
  onDone?: () => void;
}

type Phase = "idle" | "confirm" | "working";

/**
 * "Switch account". By default the current account stays signed in on this
 * browser (its key is remembered), so switching back is one tap and needs no
 * approval; other remembered accounts are listed for one-tap switching. On a
 * shared device the user can instead remove the account entirely: its key is
 * deleted on the server (DELETE own kid) and everything local is wiped.
 */
export function SwitchAccountControl({ variant, onDone }: SwitchAccountControlProps) {
  const pendingQueue = useAppStore((s) => s.pendingQueue);
  const conflicts = useAppStore((s) => s.conflicts);
  const getSignOutOptions = useAppStore((s) => s.getSignOutOptions);
  const signOutDevice = useAppStore((s) => s.signOutDevice);
  const logoutUser = useAppStore((s) => s.logoutUser);
  const flushQueue = useAppStore((s) => s.flushQueue);
  const switchAccountCleanly = useAppStore((s) => s.switchAccountCleanly);
  const switchToRememberedAccount = useAppStore(
    (s) => s.switchToRememberedAccount
  );
  const rememberedAccounts = useAppStore((s) => s.rememberedAccounts);
  const currentUser = useAppStore((s) => s.currentUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const [sharedDevice, setSharedDevice] = useState(false);
  const [noWayBack, setNoWayBack] = useState(false);
  const others = Object.values(rememberedAccounts)
    .filter((a) => a.id !== currentUser?.id)
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt);

  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [discardOk, setDiscardOk] = useState(false);
  const mountedRef = useRef(true);
  const panelRef = useRef<HTMLDivElement>(null);
  const unsyncedCount = pendingQueue.length + conflicts.length;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (phase === "confirm") {
      panelRef.current
        ?.querySelector<HTMLButtonElement>("button[data-primary]")
        ?.focus({ preventScroll: true });
    }
  }, [phase]);

  const start = () => {
    setError("");
    setSharedDevice(false);
    setNoWayBack(false);
    setPhase("confirm");
  };

  const cancel = () => {
    setError("");
    setDiscardOk(false);
    setSharedDevice(false);
    setPhase("idle");
  };

  // Warn before removing the only way into an account from this device.
  const handleSharedToggle = async (checked: boolean) => {
    setSharedDevice(checked);
    setNoWayBack(false);
    if (!checked) return;
    const options = await getSignOutOptions();
    if (mountedRef.current && options.mode === "no_recovery") setNoWayBack(true);
  };

  const switchTo = async (personId: string) => {
    haptic("tap");
    setPhase("working");
    setError("");
    try {
      await switchToRememberedAccount(personId);
      onDone?.();
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : "Could not switch.";
      setError(msg);
      pushToast(msg, "error");
      setPhase("confirm");
    }
  };

  const signOut = async () => {
    haptic("warning");
    setPhase("working");
    setError("");
    try {
      // Try to sync first; if items remain, require a second tap to discard them.
      await flushQueue();
      const left = useAppStore.getState().pendingQueue.length;
      if (left > 0 && !discardOk) {
        setDiscardOk(true);
        setError(
          `${left} unsynced ${left === 1 ? "item" : "items"} could not be sent. Tap again to discard ${left === 1 ? "it" : "them"} and sign out.`
        );
        setPhase("confirm");
        return;
      }
      if (!sharedDevice) {
        await logoutUser();
      } else {
        const options = await getSignOutOptions();
        if (options.mode === "unavailable" && options.reason === "limited") {
          // Group-only key: nothing to delete server-side, just wipe locally.
          await switchAccountCleanly({ keyRevoked: true });
        } else if (options.mode === "unavailable") {
          throw new Error(
            options.reason === "offline"
              ? "You're offline. Reconnect to remove this account from the device."
              : "Could not remove this account from the device. Try again."
          );
        } else {
          await signOutDevice();
        }
      }
      onDone?.();
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : "Could not sign out.";
      setError(msg);
      pushToast(msg, "error");
      setPhase("confirm");
    }
  };

  const isSheet = variant === "sheet";
  const btnBase = `${
    isSheet ? "min-h-tap px-4" : "min-h-tap md:min-h-[34px] px-2.5"
  } rounded-full text-label-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian`;
  const dangerBtn = `${btnBase} bg-light-error text-on-obsidian hover:opacity-90`;
  const secondaryBtn = `${btnBase} bg-alabaster border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle`;
  const textSize = isSheet ? "text-body-sm" : "text-label-sm";

  if (phase === "idle") {
    return (
      <div className="space-y-2">
        {error && (
          <p role="alert" className={`${textSize} text-light-error`}>
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={start}
          className={
            isSheet
              ? "w-full min-h-tap-lg px-4 rounded-xl bg-light-surface-card border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle flex items-center justify-center gap-2 text-label-lg font-semibold cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              : "w-full min-h-tap md:min-h-0 flex items-center gap-2 px-1.5 py-1 rounded-md text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          }
        >
          {!isSheet && <Icon name="swap_horiz" size={14} />}
          <span>Switch account</span>
        </button>
      </div>
    );
  }

  const busy = phase === "working";

  return (
    <div
      ref={panelRef}
      role="group"
      aria-label="Switch account"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
      }}
      className="relative overflow-hidden rounded-xl border p-3 space-y-2.5 bg-light-surface-subtle border-warm-stone"
    >
      {busy && sharedDevice && <span aria-hidden="true" className="splitr-wipe" />}
      <p className={`${textSize} font-semibold text-light-on-surface`}>
        Switch account
      </p>
      {others.length > 0 && (
        <ul className="space-y-1" aria-label="Accounts on this device">
          {others.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void switchTo(a.id)}
                className={`w-full text-left ${secondaryBtn} flex flex-col`}
              >
                <span className="font-semibold truncate">
                  Switch to {a.name}
                </span>
                <span className="text-light-on-surface-muted font-normal truncate">
                  {a.email}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className={`${textSize} text-light-on-surface-muted`}>
        {currentUser?.name ?? "This account"} stays signed in here, so you can
        switch back in one tap.
      </p>
      <label
        className={`flex items-start gap-2 ${textSize} text-light-on-surface cursor-pointer`}
      >
        <input
          type="checkbox"
          checked={sharedDevice}
          disabled={busy}
          onChange={(e) => void handleSharedToggle(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-obsidian"
        />
        <span>
          This is a shared device. Remove{" "}
          {currentUser?.name || currentUser?.email || "this account"} from it
        </span>
      </label>
      {sharedDevice && noWayBack && (
        <p role="alert" className={`${textSize} font-medium text-on-amber-tint`}>
          This is your only signed-in device, and nothing else is set up. To get back
          in you&apos;ll need a code sent to your email.
        </p>
      )}
      {error && (
        <p role="alert" className={`${textSize} text-light-error`}>
          {error}
        </p>
      )}
      {unsyncedCount > 0 && (
        <p role="alert" className={`${textSize} font-medium text-on-amber-tint`}>
          {unsyncedCount} unsynced {unsyncedCount === 1 ? "item" : "items"} will
          be discarded.
        </p>
      )}

      <div className={`flex flex-wrap items-center gap-1.5 ${isSheet ? "gap-2" : ""}`}>
        <button
          type="button"
          data-primary
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={() => void signOut()}
          className={`flex-1 ${dangerBtn}`}
        >
          {busy
            ? "Signing out…"
            : sharedDevice
              ? "Remove and sign out"
              : "Sign out"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={cancel}
          className={secondaryBtn}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
