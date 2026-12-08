import { useEffect, useRef, useState } from "react";
import { useAppStore } from "@/core/store";
import { Icon } from "@/ui/Icon";
import { haptic } from "@/ui/haptics";

export interface SwitchAccountControlProps {
  /** "compact" for the desktop sidebar popover, "sheet" for the mobile sheet. */
  variant: "compact" | "sheet";
  /** Called after the user leaves the account. */
  onDone?: () => void;
}

type Phase = "idle" | "confirm" | "working";

/**
 * "Switch account" with a single plain confirmation. Behind the scenes it
 * fully signs this device out (revokes and wipes its key) when the account has
 * another way back in, and otherwise keeps this device remembered.
 */
export function SwitchAccountControl({ variant, onDone }: SwitchAccountControlProps) {
  const pendingQueue = useAppStore((s) => s.pendingQueue);
  const conflicts = useAppStore((s) => s.conflicts);
  const getSignOutOptions = useAppStore((s) => s.getSignOutOptions);
  const signOutDevice = useAppStore((s) => s.signOutDevice);
  const logoutUser = useAppStore((s) => s.logoutUser);
  const pushToast = useAppStore((s) => s.pushToast);

  const [phase, setPhase] = useState<Phase>("idle");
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
    if (phase === "confirm") {
      panelRef.current
        ?.querySelector<HTMLButtonElement>("button[data-primary]")
        ?.focus({ preventScroll: true });
    }
  }, [phase]);

  const start = () => {
    setError("");
    setPhase("confirm");
  };

  const cancel = () => {
    setError("");
    setPhase("idle");
  };

  const signOut = async () => {
    haptic("warning");
    setPhase("working");
    setError("");
    try {
      const options = await getSignOutOptions();
      if (options.mode === "full") {
        await signOutDevice();
      } else {
        await logoutUser();
      }
      onDone?.();
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : "Could not sign out.";
      setError(msg);
      pushToast(msg, "error");
      setPhase("idle");
    }
  };

  const isSheet = variant === "sheet";
  const btnBase = `${
    isSheet ? "min-h-[44px] px-4" : "min-h-[44px] md:min-h-[34px] px-2.5"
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
              ? "w-full min-h-[48px] px-4 rounded-xl bg-light-surface-card border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle flex items-center justify-center gap-2 text-label-lg font-semibold cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              : "w-full min-h-[44px] md:min-h-0 flex items-center gap-2 px-1.5 py-1 rounded-md text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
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
      className="rounded-xl border p-3 space-y-2.5 bg-light-surface-subtle border-warm-stone"
    >
      <p className={`${textSize} font-semibold text-light-on-surface`}>
        Sign out of this account?
      </p>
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
          {busy ? "Signing out…" : "Sign out"}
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
