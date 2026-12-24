import { api } from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { isDeviceRevokedError } from "@/lib/api";
import {
  invalidateGroupQueries,
  invalidateUserGroups,
} from "@/lib/queryClient";
import type { StateCreator } from "zustand";
import {
  isNetworkError,
  clearRemindersSettledBy,
  respondToSettlement,
  uid,
} from "@/store/helpers";
import type { AppStore, LedgerSlice } from "@/store/types";

export const createSettlementsActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    LedgerSlice,
    | "recordSettlement"
    | "voidSettlement"
    | "confirmSettlement"
    | "rejectSettlement"
    | "cancelSettlement"
  >
> = (set, get) => ({
  recordSettlement: async ({
    groupId,
    from,
    to,
    amount,
    note,
    counterpartyName,
  }) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      get().pushToast(
        "Please join the group first before settling up.",
        "error"
      );
      throw new Error("Please join the group first.");
    }

    // Receiver recording a payment they got: send `from` so the server confirms it at once.
    // Otherwise keep the legacy {to, amount} shape (payer = caller → pending).
    const receiverRecorded = to === personId && from !== personId;
    const payload = receiverRecorded
      ? { to, amount, note, from }
      : { to, amount, note };
    const nonce = generateNonce();
    const queueOffline = () => {
      const tempId = uid("offline_stl");
      set((s) => ({
        pendingQueue: [
          ...s.pendingQueue,
          {
            id: uid("q"),
            nonce,
            type: "RECORD_SETTLEMENT",
            tempId,
            groupId,
            from,
            payload,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      get().pushToast(
        receiverRecorded
          ? "Payment saved offline. Will sync when online"
          : "Payment saved offline. It will be sent for confirmation when you're back online",
        "info"
      );
      if (!receiverRecorded) {
        clearRemindersSettledBy(get().currentUser?.id, groupId, to, (id) =>
          get().markNudgeRead(id)
        );
      }
    };

    if (!navigator.onLine) {
      queueOffline();
      return "queued";
    }

    try {
      const created = await api.recordSettlement(
        groupId,
        payload,
        personId,
        nonce
      );
      await invalidateGroupQueries(groupId);
      const status =
        created?.status === "confirmed" || receiverRecorded
          ? "confirmed"
          : "pending";
      const who = counterpartyName?.trim() || (receiverRecorded ? "" : "them");
      get().pushToast(
        status === "confirmed"
          ? who
            ? `Payment from ${who} recorded`
            : "Payment recorded"
          : `Payment recorded. Waiting for ${who} to confirm`,
        "success"
      );
      if (!receiverRecorded) {
        clearRemindersSettledBy(get().currentUser?.id, groupId, to, (id) =>
          get().markNudgeRead(id)
        );
      }
      return status;
    } catch (err) {
      if (isNetworkError(err)) {
        queueOffline();
        return "queued";
      }
      if (isDeviceRevokedError(err)) {
        get().setGroupTokens(groupId, { keyRegistered: false });
        void invalidateUserGroups(get().currentUser?.id);
      }
      throw err;
    }
  },

  voidSettlement: async (groupId, settlementId) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to void a settlement.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    await api.voidSettlement(
      groupId,
      settlementId,
      personId,
      generateNonce()
    );
    await invalidateGroupQueries(groupId);
    get().pushToast("Payment undone", "info");
  },

  confirmSettlement: (groupId, settlementId) =>
    respondToSettlement(get, groupId, settlementId, "confirm"),

  rejectSettlement: (groupId, settlementId, reason) =>
    respondToSettlement(get, groupId, settlementId, "reject", reason),

  cancelSettlement: (groupId, settlementId) =>
    respondToSettlement(get, groupId, settlementId, "cancel"),
});
