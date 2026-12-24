import { api } from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { invalidateGroupQueries } from "@/lib/queryClient";
import type { StateCreator } from "zustand";
import type { AppStore, LedgerSlice } from "@/store/types";

export const createExpenseReviewActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    LedgerSlice,
    | "disputeExpense"
    | "clearExpenseDispute"
    | "confirmExpense"
    | "rejectExpense"
  >
> = (...[, get]) => ({
  disputeExpense: async (groupId, expenseId, reason) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to flag an expense.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    const trimmed = reason.trim();
    if (!trimmed) {
      throw new Error("Please enter a reason for flagging this expense.");
    }
    await api.disputeExpense(
      groupId,
      expenseId,
      trimmed,
      personId,
      generateNonce()
    );
    await invalidateGroupQueries(groupId);
    get().pushToast("Expense flagged for review", "info");
  },

  clearExpenseDispute: async (groupId, expenseId) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to clear a dispute.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    await api.clearExpenseDispute(
      groupId,
      expenseId,
      personId,
      generateNonce()
    );
    await invalidateGroupQueries(groupId);
    get().pushToast("Dispute cleared", "success");
  },

  confirmExpense: async (groupId, expenseId, expectedVersion) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to confirm this expense.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    try {
      await api.confirmExpense(
        groupId,
        expenseId,
        personId,
        generateNonce(),
        expectedVersion
      );
    } finally {
      // A 409 (already confirmed / changed) still means our copy is stale.
      await invalidateGroupQueries(groupId);
    }
    get().pushToast("Expense confirmed", "success");
  },

  rejectExpense: async (groupId, expenseId, reason, expectedVersion) => {
    if (!navigator.onLine) {
      throw new Error("You're offline. Reconnect to reject this expense.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    try {
      await api.rejectExpense(
        groupId,
        expenseId,
        personId,
        generateNonce(),
        reason,
        expectedVersion
      );
    } finally {
      await invalidateGroupQueries(groupId);
    }
    get().pushToast("Expense rejected", "info");
  },
});
