export const SW_UPDATE_EVENT = "splitr:sw-update";

type SwUpdateTrigger = (reloadPage?: boolean) => Promise<void>;

let pendingUpdateTrigger: SwUpdateTrigger | null = null;
let pendingUpdateAvailable = false;

/** Stores the pending service worker update trigger and notifies listeners. */
export function registerPendingSwUpdate(trigger: SwUpdateTrigger): void {
  pendingUpdateTrigger = trigger;
  pendingUpdateAvailable = true;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
  }
}

export function hasPendingSwUpdate(): boolean {
  return pendingUpdateAvailable;
}

export function dismissPendingSwUpdate(): void {
  pendingUpdateAvailable = false;
}

/** Applies the queued service worker update when the user confirms reload. */
export function applyPendingSwUpdate(): Promise<void> | void {
  const trigger = pendingUpdateTrigger;
  pendingUpdateTrigger = null;
  pendingUpdateAvailable = false;
  if (trigger) {
    return trigger(true);
  }
  if (typeof window !== "undefined") {
    window.location.reload();
  }
}
