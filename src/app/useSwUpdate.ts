import { useEffect, useRef, useState } from "react";
import {
  applyPendingSwUpdate,
  hasPendingSwUpdate,
  isSwUpdateBannerSnoozed,
  setUpdateBlocked,
  SW_UPDATE_EVENT,
} from "@/core/swUpdate";

/**
 * Service-worker update lifecycle: tracks readiness/snooze and installs the
 * update only when the user is not busy (no sheet open, nothing unsynced).
 */
export function useSwUpdate(updateBlocked: boolean, pendingQueueLength: number) {
  const [swUpdateReady, setSwUpdateReady] = useState<boolean>(() =>
    hasPendingSwUpdate()
  );
  const [swBannerSnoozed, setSwBannerSnoozed] = useState<boolean>(() =>
    isSwUpdateBannerSnoozed()
  );

  useEffect(() => {
    const onSwUpdate = () => {
      setSwUpdateReady(hasPendingSwUpdate());
      setSwBannerSnoozed(isSwUpdateBannerSnoozed());
    };
    window.addEventListener(SW_UPDATE_EVENT, onSwUpdate);
    return () => {
      window.removeEventListener(SW_UPDATE_EVENT, onSwUpdate);
    };
  }, []);

  // Was the user busy (sheet open / unsynced changes) at any point since this
  // update became ready? Then never reload under them in the foreground: wait
  // for "Update now" or for the app to be backgrounded.
  const blockedSinceUpdateReadyRef = useRef(false);

  useEffect(() => {
    setUpdateBlocked(updateBlocked);
    if (!swUpdateReady) {
      blockedSinceUpdateReadyRef.current = false;
    } else if (updateBlocked) {
      blockedSinceUpdateReadyRef.current = true;
    }
  }, [updateBlocked, swUpdateReady]);

  useEffect(() => {
    if (!swUpdateReady || updateBlocked || swBannerSnoozed) return;
    if (document.hidden) {
      void applyPendingSwUpdate();
      return;
    }
    if (blockedSinceUpdateReadyRef.current) return;
    const timer = window.setTimeout(() => {
      if (!updateBlocked && !isSwUpdateBannerSnoozed()) {
        void applyPendingSwUpdate();
      }
    }, 1500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [swUpdateReady, updateBlocked, swBannerSnoozed]);

  useEffect(() => {
    const onVisibilityChange = () => {
      // Install while the app is in the background, so it never reloads in
      // the user's face. Open forms flush their drafts on SW_APPLYING_EVENT and
      // are restored after the reload; only an in-flight offline sync waits.
      if (
        document.visibilityState === "hidden" &&
        hasPendingSwUpdate() &&
        pendingQueueLength === 0
      ) {
        void applyPendingSwUpdate();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pendingQueueLength]);

  return { swUpdateReady, swBannerSnoozed };
}
