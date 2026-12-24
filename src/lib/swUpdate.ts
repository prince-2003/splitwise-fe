export const SW_UPDATE_EVENT = "splitr:sw-update";
export const SW_APPLYING_EVENT = "splitr:sw-applying";

type SwUpdateTrigger = (reloadPage?: boolean) => Promise<void>;

let pendingUpdateTrigger: SwUpdateTrigger | null = null;
let pendingUpdateAvailable = false;
let updateBlocked = false;
let isApplying = false;
let bannerSnoozedUntil = 0;
let snoozeTimer: number | null = null;

function dispatchSwUpdateEvent(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
  }
}

/** Stores the pending service worker update trigger and notifies listeners. */
export function registerPendingSwUpdate(trigger: SwUpdateTrigger): void {
  pendingUpdateTrigger = trigger;
  pendingUpdateAvailable = true;
  dispatchSwUpdateEvent();
}

export function hasPendingSwUpdate(): boolean {
  return pendingUpdateAvailable;
}

export function dismissPendingSwUpdate(): void {
  pendingUpdateAvailable = false;
}

export function setUpdateBlocked(blocked: boolean): void {
  updateBlocked = blocked;
}

export function isUpdateBlocked(): boolean {
  return updateBlocked;
}

export function isApplyingSwUpdate(): boolean {
  return isApplying;
}

export function isSwUpdateBannerSnoozed(): boolean {
  return bannerSnoozedUntil > Date.now();
}

/**
 * Temporarily hides the update banner for `ms` milliseconds without clearing
 * `pendingUpdateAvailable`.
 */
export function snoozeSwUpdateBanner(ms = 120_000): void {
  const duration = Math.max(0, ms);
  bannerSnoozedUntil = Date.now() + duration;
  if (snoozeTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(snoozeTimer);
    snoozeTimer = null;
  }
  dispatchSwUpdateEvent();
  if (typeof window !== "undefined" && duration > 0) {
    snoozeTimer = window.setTimeout(() => {
      snoozeTimer = null;
      bannerSnoozedUntil = 0;
      dispatchSwUpdateEvent();
    }, duration);
  }
}

/**
 * "Later": hides the banner and stops any automatic foreground reload for the
 * rest of this session. The update then installs the next time the app is
 * backgrounded/closed (or when the user taps "Update now").
 */
export function deferSwUpdateForSession(): void {
  bannerSnoozedUntil = Number.POSITIVE_INFINITY;
  if (snoozeTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(snoozeTimer);
    snoozeTimer = null;
  }
  dispatchSwUpdateEvent();
}

/**
 * Acquires the single-reload guard and synchronously notifies listeners to
 * flush unsaved drafts before the service worker replaces the page.
 */
export function markSwApplying(): boolean {
  if (isApplying) return false;
  isApplying = true;
  if (snoozeTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(snoozeTimer);
    snoozeTimer = null;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SW_APPLYING_EVENT));
  }
  return true;
}

/**
 * Reloads when a newer service worker takes over. The first one to control a page is not an
 * update: reloading then would lose what the opening link carried.
 */
export function reloadOnNewServiceWorker(
  sw: Pick<ServiceWorkerContainer, "controller" | "addEventListener">,
  reload: () => void
): void {
  let controlled = Boolean(sw.controller);
  sw.addEventListener("controllerchange", () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    if (markSwApplying()) reload();
  });
}

/** Applies the queued service worker update after flushing drafts cleanly. */
export function applyPendingSwUpdate(): Promise<void> | void {
  if (!markSwApplying()) return;

  const trigger = pendingUpdateTrigger;
  pendingUpdateTrigger = null;
  pendingUpdateAvailable = false;
  bannerSnoozedUntil = 0;

  if (trigger) {
    try {
      return Promise.resolve(trigger(true)).catch((err) => {
        isApplying = false;
        throw err;
      });
    } catch (err) {
      isApplying = false;
      throw err;
    }
  }
  if (typeof window !== "undefined") {
    window.location.reload();
  }
}

/** Resets internal update state; intended for unit tests only. */
export function _resetSwUpdateStateForTests(): void {
  pendingUpdateTrigger = null;
  pendingUpdateAvailable = false;
  updateBlocked = false;
  isApplying = false;
  bannerSnoozedUntil = 0;
  if (snoozeTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(snoozeTimer);
  }
  snoozeTimer = null;
}
