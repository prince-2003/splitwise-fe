import { useEffect, useRef, useState } from "react";
import { useAppStore, type SignOutOptions } from "@/core/store";
import { Icon } from "@/ui/Icon";

export interface SwitchAccountControlProps {
  /** "compact" for the desktop sidebar popover, "sheet" for the mobile sheet. */
  variant: "compact" | "sheet";
  /** Called after the user leaves the account (or goes to set up protection). */
  onDone?: () => void;
}

type Phase =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "decide"; options: SignOutOptions }
  | { kind: "working" };

function joinWays(ways: string[]): string {
  if (ways.length <= 1) return ways[0] ?? "";
  return `${ways.slice(0, -1).join(", ")} or ${ways[ways.length - 1]}`;
}

/**
 * "Switch account" that fully signs this device out (revokes and wipes its
 * key) only when the user has another way back in. Otherwise it explains the
 * risk and offers to set up a passkey / backup codes first, or to switch while
 * keeping this device remembered.
 */
export function SwitchAccountControl({ variant, onDone }: SwitchAccountControlProps) {
  const pendingQueue = useAppStore((s) => s.pendingQueue);
  const conflicts = useAppStore((s) => s.conflicts);
  const getSignOutOptions = useAppStore((s) => s.getSignOutOptions);
  const signOutDevice = useAppStore((s) => s.signOutDevice);
  const logoutUser = useAppStore((s) => s.logoutUser);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const pushToast = useAppStore((s) => s.pushToast);

  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState("");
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
    if (phase.kind === "decide") {
      panelRef.current
        ?.querySelector<HTMLButtonElement>("button[data-primary]")
        ?.focus({ preventScroll: true });
    }
  }, [phase.kind]);

  const start = async () => {
    setError("");
    setPhase({ kind: "checking" });
    const options = await getSignOutOptions();
    if (!mountedRef.current) return;
    setPhase({ kind: "decide", options });
  };

  const cancel = () => {
    setError("");
    setPhase({ kind: "idle" });
  };

  const fullSignOut = async () => {
    setPhase({ kind: "working" });
    setError("");
    try {
      await signOutDevice();
      onDone?.();
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : "Could not sign out.";
      setError(msg);
      pushToast(msg, "error");
      setPhase({ kind: "idle" });
    }
  };

  const rememberedSwitch = async () => {
    setPhase({ kind: "working" });
    await logoutUser();
    onDone?.();
  };

  const goSetUp = () => {
    setPhase({ kind: "idle" });
    setActiveNav("devices");
    onDone?.();
  };

  const isSheet = variant === "sheet";
  const btnBase = `${
    isSheet ? "min-h-[44px] px-4" : "min-h-[44px] md:min-h-[34px] px-2.5"
  } rounded-full text-label-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian`;
  const primaryBtn = `${btnBase} bg-obsidian text-on-obsidian hover:opacity-90`;
  const dangerBtn = `${btnBase} bg-light-error text-on-obsidian hover:opacity-90`;
  const secondaryBtn = `${btnBase} bg-alabaster border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle`;
  const textSize = isSheet ? "text-body-sm" : "text-label-sm";

  if (phase.kind === "idle" || phase.kind === "checking") {
    return (
      <div className="space-y-2">
        {error && (
          <p role="alert" className={`${textSize} text-light-error`}>
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void start()}
          disabled={phase.kind === "checking"}
          aria-busy={phase.kind === "checking" || undefined}
          className={
            isSheet
              ? "w-full min-h-[48px] px-4 rounded-xl bg-light-surface-card border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle flex items-center justify-center gap-2 text-label-lg font-semibold cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              : "w-full min-h-[44px] md:min-h-0 flex items-center gap-2 px-1.5 py-1 rounded-md text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          }
        >
          {!isSheet && <Icon name="swap_horiz" size={14} />}
          <span>{phase.kind === "checking" ? "Checking…" : "Switch account"}</span>
        </button>
      </div>
    );
  }

  const busy = phase.kind === "working";
  const options = phase.kind === "decide" ? phase.options : null;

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
      className={`rounded-xl border p-3 space-y-2.5 ${
        options?.mode === "full"
          ? "bg-light-surface-subtle border-warm-stone"
          : "bg-amber-tint border-amber/30"
      }`}
    >
      {unsyncedCount > 0 && (
        <p role="alert" className={`${textSize} font-medium text-on-amber-tint`}>
          {unsyncedCount} unsynced {unsyncedCount === 1 ? "item" : "items"} will
          be discarded.
        </p>
      )}

      {options?.mode === "full" && (
        <p className={`${textSize} text-light-on-surface`}>
          This signs this device out completely and removes its key. You can
          sign back in with {joinWays(options.waysBackIn)}.
        </p>
      )}
      {options?.mode === "no_recovery" && (
        <p className={`${textSize} text-on-amber-tint`}>
          This device is your only way into Splitr. Add a passkey or backup
          codes first — otherwise signing out would lock you out for good.
        </p>
      )}
      {options?.mode === "unavailable" && (
        <p className={`${textSize} text-on-amber-tint`}>
          {options.reason === "offline"
            ? "You're offline, so this device can't be fully signed out right now."
            : options.reason === "limited"
              ? "This device only has access to some groups, so it can't be fully signed out from here."
              : "Couldn't check your other sign-in options."}{" "}
          Switching will keep this device remembered: anyone who enters your
          email here can get back in.
        </p>
      )}

      <div className={`flex flex-wrap items-center gap-1.5 ${isSheet ? "gap-2" : ""}`}>
        {options?.mode === "full" && (
          <button
            type="button"
            data-primary
            disabled={busy}
            onClick={() => void fullSignOut()}
            className={`flex-1 ${dangerBtn}`}
          >
            {busy ? "Signing out…" : "Sign out"}
          </button>
        )}
        {options?.mode === "no_recovery" && (
          <>
            <button
              type="button"
              data-primary
              disabled={busy}
              onClick={goSetUp}
              className={`flex-1 ${primaryBtn}`}
            >
              Set up passkey or codes
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void rememberedSwitch()}
              className={`flex-1 ${secondaryBtn}`}
            >
              Switch, keep device remembered
            </button>
          </>
        )}
        {options?.mode === "unavailable" && (
          <button
            type="button"
            data-primary
            disabled={busy}
            onClick={() => void rememberedSwitch()}
            className={`flex-1 ${primaryBtn}`}
          >
            Switch anyway
          </button>
        )}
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
