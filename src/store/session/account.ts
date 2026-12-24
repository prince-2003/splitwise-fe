import { api } from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { invalidateUserGroups, queryClient } from "@/lib/queryClient";
import type { StateCreator } from "zustand";
import type { AppStore, SessionSlice } from "@/store/types";

export const createAccountActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    SessionSlice,
    | "updateMyUpiId"
    | "exportMyData"
    | "deleteMyAccount"
    | "handleAccountDeleted"
    | "handleGroupKicked"
  >
> = (set, get) => ({
  updateMyUpiId: async (upiId) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to save your UPI ID.");
    }
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please sign in first.");
    }
    const normalized = upiId?.trim() || "";
    const updated = await api.updateMyUpiId(
      normalized,
      user.id,
      generateNonce()
    );
    set((s) => ({
      currentUser: s.currentUser
        ? { ...s.currentUser, upiId: updated.upiId }
        : null,
    }));
    await Promise.all([
      invalidateUserGroups(user.id),
      queryClient.invalidateQueries({ queryKey: ["group"] }),
    ]);
    get().pushToast(
      updated.upiId ? "UPI ID saved" : "UPI ID removed",
      "success"
    );
  },

  exportMyData: async () => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to download your data.");
    }
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please sign in first.");
    }
    const data = await api.exportMyData(user.id, generateNonce());
    const d = new Date();
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `splitr-export-${ymd}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    get().pushToast("Data export downloaded", "success");
  },

  deleteMyAccount: async ({ confirmEmail, confirmUnsettled }) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to delete your account.");
    }
    const user = get().currentUser;
    if (!user) {
      throw new Error("Please sign in first.");
    }
    await api.deleteMyAccount(
      { confirmEmail, confirmUnsettled },
      user.id,
      generateNonce()
    );
    await get().switchAccountCleanly({ keyRevoked: true });
    get().pushToast("Account permanently deleted", "info");
  },

  handleAccountDeleted: async () => {
    const hadSession =
      Boolean(get().currentUser) || Object.keys(get().tokens).length > 0;
    if (!hadSession) return;
    await get().switchAccountCleanly({ keyRevoked: true });
    get().pushToast("Your account has been permanently deleted.", "info");
  },

  handleGroupKicked: (groupId) => {
    const userId = get().currentUser?.id;
    set((s) => {
      const nextTokens = { ...s.tokens };
      delete nextTokens[groupId];
      const kickedActive =
        s.activeNav === "group" && s.activeGroupId === groupId;
      return {
        pendingQueue: s.pendingQueue.filter((q) => q.groupId !== groupId),
        tokens: nextTokens,
        ...(kickedActive
          ? { activeNav: "dashboard" as const, activeGroupId: null }
          : {}),
      };
    });
    queryClient.removeQueries({ queryKey: ["group", groupId] });
    void invalidateUserGroups(userId);
    get().pushToast("You were removed from this group", "info");
  },
});
