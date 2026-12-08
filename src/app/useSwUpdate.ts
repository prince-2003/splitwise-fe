import { useEffect, useState } from "react";
import {
  applyPendingSwUpdate,
  hasPendingSwUpdate,
  isSwUpdateBannerSnoozed,
  setUpdateBlocked,
  SW_UPDATE_EVENT,
} from "@/core/swUpdate";

/**
 * Service-worker update lifecycle: tracks readiness/snooze. While the app is on
 * screen the update only installs when the user taps "Update now"; otherwise it
 * installs once the app is backgrounded and the user isn't busy.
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

  useEffect(() => {
    setUpdateBlocked(updateBlocked);
  }, [updateBlocked]);

  // Never auto-reload while the app is on screen; only catch the case where
  // the update became installable while already in the background.
  useEffect(() => {
    if (!swUpdateReady || updateBlocked) return;
    if (document.hidden) void applyPendingSwUpdate();
  }, [swUpdateReady, updateBlocked]);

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
