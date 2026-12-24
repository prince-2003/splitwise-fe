import {
  api,
  unwrapPaginated,
  type PaginatedResponse,
  type RawExpense,
} from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { isDeviceRevokedError } from "@/lib/api";
import {
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { StateCreator } from "zustand";
import { isNetworkError, uid } from "@/store/helpers";
import type { AppStore, LedgerSlice } from "@/store/types";

export const createExpensesActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    LedgerSlice,
    | "addExpense"
    | "updateExpense"
    | "deleteExpense"
  >
> = (set, get) => ({
  addExpense: async ({
    groupId,
    title,
    amount,
    paidBy,
    category,
    expenseDate,
    notes,
    kind,
    source,
    splits,
  }) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      get().pushToast(
        "Join the group via its invite link before adding expenses.",
        "error"
      );
      throw new Error("Please join the group first.");
    }

    const nonce = generateNonce();
    const trimmedNotes = notes?.trim();
    const apiPayload = {
      description: title,
      amount,
      paid_by: paidBy,
      ...(category ? { category } : {}),
      ...(expenseDate ? { expenseDate } : {}),
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      ...(kind ? { kind } : {}),
      ...(source ? { source } : {}),
      split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
    };

    const queueOffline = () => {
      const tempId = uid("offline_exp");
      set((s) => ({
        pendingQueue: [
          ...s.pendingQueue,
          {
            id: uid("q"),
            nonce,
            type: "ADD_EXPENSE",
            tempId,
            groupId,
            payload: apiPayload,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      get().pushToast("Saved offline. Will sync when online", "info");
    };

    if (!navigator.onLine) {
      queueOffline();
      return;
    }

    try {
      await api.addExpense(groupId, apiPayload, personId, nonce);
      await invalidateGroupQueries(groupId);
      get().pushToast("Expense added", "success");
    } catch (err) {
      if (isNetworkError(err)) {
        queueOffline();
        return;
      }
      if (isDeviceRevokedError(err)) {
        get().setGroupTokens(groupId, { keyRegistered: false });
        void invalidateUserGroups(get().currentUser?.id);
      }
      throw err;
    }
  },

  updateExpense: async (
    groupId,
    expenseId,
    { title, amount, paidBy, category, expenseDate, notes, kind, source, splits }
  ) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      get().pushToast(
        "Only the expense creator can edit this expense.",
        "error"
      );
      throw new Error("Only the expense creator can edit this expense.");
    }

    const cachedExps = unwrapPaginated(
      queryClient.getQueryData<RawExpense[] | PaginatedResponse<RawExpense>>(
        queryKeys.groupExpenses(groupId)
      )
    ).items;
    const existingExp = cachedExps.find((e) => e._id === expenseId);
    const nonce = generateNonce();
    const trimmedNotes = notes !== undefined ? notes.trim() : undefined;
    const apiPayload = {
      description: title,
      amount,
      paid_by: paidBy,
      ...(category ? { category } : {}),
      ...(expenseDate ? { expenseDate } : {}),
      ...(trimmedNotes !== undefined ? { notes: trimmedNotes } : {}),
      ...(kind ? { kind } : {}),
      ...(source ? { source } : {}),
      expectedVersion: existingExp?.version ?? 1,
      split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
    };

    const queueOffline = () => {
      set((s) => ({
        pendingQueue: [
          ...s.pendingQueue,
          {
            id: uid("q"),
            nonce,
            type: "UPDATE_EXPENSE",
            groupId,
            expenseId,
            payload: apiPayload,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      get().pushToast("Edit saved offline. Will sync when online", "info");
    };

    if (!navigator.onLine || expenseId.startsWith("offline_")) {
      queueOffline();
      return;
    }

    try {
      await api.updateExpense(
        groupId,
        expenseId,
        apiPayload,
        personId,
        nonce
      );
      await invalidateGroupQueries(groupId);
      get().pushToast("Expense updated", "success");
    } catch (err) {
      if (isNetworkError(err)) {
        queueOffline();
        return;
      }
      if (isDeviceRevokedError(err)) {
        get().setGroupTokens(groupId, { keyRegistered: false });
        void invalidateUserGroups(get().currentUser?.id);
      }
      throw err;
    }
  },

  deleteExpense: async (groupId, expenseId) => {
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      get().pushToast(
        "Only the person who paid can delete this expense.",
        "error"
      );
      return;
    }

    const cachedExp = unwrapPaginated(
      queryClient.getQueryData<RawExpense[] | PaginatedResponse<RawExpense>>(
        queryKeys.groupExpenses(groupId)
      )
    ).items.find((e) => e._id === expenseId);
    const expectedVersion = cachedExp?.version;

    const nonce = generateNonce();
    const queueOffline = () => {
      set((s) => {
        if (expenseId.startsWith("offline_")) {
          return {
            pendingQueue: s.pendingQueue.filter(
              (q) =>
                !(
                  (q.type === "ADD_EXPENSE" && q.tempId === expenseId) ||
                  (q.type === "UPDATE_EXPENSE" && q.expenseId === expenseId)
                )
            ),
          };
        }
        return {
          pendingQueue: [
            ...s.pendingQueue,
            {
              id: uid("q"),
              nonce,
              type: "DELETE_EXPENSE",
              groupId,
              expenseId,
              expectedVersion,
              createdAt: new Date().toISOString(),
            },
          ],
        };
      });
      get().pushToast(
        expenseId.startsWith("offline_")
          ? "Unsynced expense removed"
          : "Delete saved offline. It will sync when you're back online",
        "info"
      );
    };

    if (!navigator.onLine || expenseId.startsWith("offline_")) {
      queueOffline();
      return;
    }

    try {
      await api.deleteExpense(
        groupId,
        expenseId,
        personId,
        nonce,
        expectedVersion
      );
      await invalidateGroupQueries(groupId);
      get().pushToast("Expense deleted", "info");
    } catch (err) {
      if (isNetworkError(err)) {
        queueOffline();
        return;
      }
      if (isDeviceRevokedError(err)) {
        get().setGroupTokens(groupId, { keyRegistered: false });
        void invalidateUserGroups(get().currentUser?.id);
      }
      get().pushToast(
        err instanceof Error ? err.message : "Failed to delete expense",
        "error"
      );
    }
  },
});
