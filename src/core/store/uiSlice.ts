import type { StateCreator } from "zustand";
import { uid } from "@/core/store/helpers";
import type { AppStore, UiSlice } from "@/core/store/types";

const MAX_VISIBLE_TOASTS = 4;

export const createUiSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  UiSlice
> = (set, get) => ({
  activeNav: "dashboard",
  activeGroupId: null,
  simplifyDebts: true,
  isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
  toasts: [],
  setActiveNav: (nav, groupId = null) =>
    set({ activeNav: nav, activeGroupId: groupId }),
  emailSheet: null,
  openEmailSheet: (mode) => set({ emailSheet: mode }),
  closeEmailSheet: () => set({ emailSheet: null }),

  setOnlineStatus: (online) => {
    const wasOffline = !get().isOnline;
    set({ isOnline: online });
    if (online) {
      if (wasOffline) {
        get().pushToast("Back online — syncing changes...", "info");
      }
      if (wasOffline || get().pendingQueue.length > 0) {
        void get().flushQueue();
      }
    } else if (!wasOffline) {
      get().pushToast("You are offline — changes will queue locally", "info");
    }
  },

  toggleSimplifyDebts: () =>
    set((s) => ({ simplifyDebts: !s.simplifyDebts })),

  pushToast: (message, type = "success") => {
    const id = uid("toast");
    set((s) => {
      // A repeat of a toast that's still showing replaces it (fresh id =
      // fresh timer + re-announcement) instead of stacking copies.
      const rest = s.toasts.filter(
        (t) => !(t.message === message && t.type === type)
      );
      // Keep the stack short; drop the oldest non-error first so an error
      // isn't pushed off screen by later confirmations.
      const next = [...rest, { id, message, type }];
      while (next.length > MAX_VISIBLE_TOASTS) {
        const dropAt = next.findIndex((t) => t.type !== "error");
        next.splice(dropAt === -1 || dropAt === next.length - 1 ? 0 : dropAt, 1);
      }
      return { toasts: next };
    });
    // Auto-dismiss timing lives in <ToastStack> so it can pause while the
    // toast is hovered or focused.
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
});
