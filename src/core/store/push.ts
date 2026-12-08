import { api } from "@/core/apiClient";
import { generateNonce } from "@/core/deviceAuth";

/** Resolves to undefined if `p` doesn't settle in time (never rejects). */
export function settleWithin<T>(p: Promise<T> | undefined, ms: number): Promise<T | undefined> {
  if (!p) return Promise.resolve(undefined);
  return Promise.race([
    p.catch(() => undefined),
    new Promise<undefined>((r) => setTimeout(() => r(undefined), ms)),
  ]);
}

/**
 * Removes this browser's push subscription and, when the account is known,
 * tells the server to forget it, so a signed-out account's notifications
 * never reach whoever uses this browser next. Best effort.
 */
export async function dropPushSubscription(personId: string | null | undefined): Promise<void> {
  try {
    const reg = await settleWithin(navigator.serviceWorker?.getRegistration?.(), 2000);
    const sub = await settleWithin(reg?.pushManager?.getSubscription?.(), 2000);
    if (!sub) return;
    const endpoint = sub.endpoint;
    await settleWithin(sub.unsubscribe(), 2000);
    if (personId && navigator.onLine) {
      await settleWithin(api.unsubscribePush(endpoint, personId, generateNonce()), 4000);
    }
  } catch {
    // Best effort
  }
}
