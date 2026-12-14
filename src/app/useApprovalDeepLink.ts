import { useEffect } from "react";
import { queryClient } from "@/core/queryClient";
import { useAppStore } from "@/core/store";

/**
 * Tapping a "sign-in request" push opens the app on the Devices page, where
 * pending approvals are listed. The service worker either posts a message to
 * an open window or opens "/?approvals=1". The URL carries no secret.
 */
export function useApprovalDeepLink() {
  const userId = useAppStore((s) => s.currentUser?.id ?? "");
  const setActiveNav = useAppStore((s) => s.setActiveNav);

  useEffect(() => {
    if (!userId) return;
    const surface = () => {
      setActiveNav("devices", null);
      void queryClient.invalidateQueries({ queryKey: ["account", userId, "approvals"] });
    };
    const params = new URLSearchParams(window.location.search);
    if (params.get("approvals") === "1") {
      params.delete("approvals");
      const qs = params.toString();
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
      );
      surface();
    }
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === "splitr-open-approvals") surface();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [userId, setActiveNav]);
}
