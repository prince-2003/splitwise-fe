import { api, ApiError, unwrapPaginated, type PaginatedResponse, type RawExpense } from "@/core/apiClient";
import { resolveTemplateInrSplits } from "@/core/ledger";
import { generateNonce } from "@/core/deviceAuth";
import { invalidateGroupQueries, invalidateUserGroups, queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import type { StateCreator } from "zustand";
import { isNetworkError, clearRemindersSettledBy, respondToSettlement, uid } from "@/core/store/helpers";
import type { AppStore, LedgerSlice } from "@/core/store/types";

export const createLedgerSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  LedgerSlice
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
      get().pushToast("Saved offline — will sync when online", "info");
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
      if (err instanceof ApiError && err.status === 403) {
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
      get().pushToast("Edit saved offline — will sync when online", "info");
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
      if (err instanceof ApiError && err.status === 403) {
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
          : "Delete saved offline — it will sync when you're back online",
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
      if (err instanceof ApiError && err.status === 403) {
        get().setGroupTokens(groupId, { keyRegistered: false });
        void invalidateUserGroups(get().currentUser?.id);
      }
      get().pushToast(
        err instanceof Error ? err.message : "Failed to delete expense",
        "error"
      );
    }
  },

  disputeExpense: async (groupId, expenseId, reason) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to flag an expense.");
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
      throw new Error("You are offline — reconnect to clear a dispute.");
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
      throw new Error("You are offline — reconnect to confirm this expense.");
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
      throw new Error("You are offline — reconnect to reject this expense.");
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
          ? "Payment saved offline — will sync when online"
          : "Payment saved offline — it will be sent for confirmation when you're back online",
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
          : `Payment recorded — waiting for ${who} to confirm`,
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
      if (err instanceof ApiError && err.status === 403) {
        get().setGroupTokens(groupId, { keyRegistered: false });
        void invalidateUserGroups(get().currentUser?.id);
      }
      throw err;
    }
  },

  voidSettlement: async (groupId, settlementId) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to void a settlement.");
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
    get().pushToast("Settlement voided", "info");
  },

  confirmSettlement: (groupId, settlementId) =>
    respondToSettlement(get, groupId, settlementId, "confirm"),

  rejectSettlement: (groupId, settlementId, reason) =>
    respondToSettlement(get, groupId, settlementId, "reject", reason),

  cancelSettlement: (groupId, settlementId) =>
    respondToSettlement(get, groupId, settlementId, "cancel"),

  createGroupTemplate: async (
    groupId,
    {
      title,
      amount,
      category,
      notes,
      splitMethod = "exact",
      splits,
      cadence = "monthly",
      dayOfMonth = 1,
      nextDueDate,
    }
  ) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to save a recurring template.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    const clampedDay = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
    await api.createGroupTemplate(
      groupId,
      {
        title: title.trim(),
        amount,
        ...(category ? { category } : {}),
        ...(notes?.trim() ? { notes: notes.trim() } : {}),
        splitMethod,
        split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        cadence,
        dayOfMonth: clampedDay,
        ...(nextDueDate ? { nextDueDate } : {}),
      },
      personId,
      generateNonce()
    );
    await queryClient.invalidateQueries({
      queryKey: queryKeys.groupTemplates(groupId),
      exact: true,
    });
  },

  updateGroupTemplate: async (groupId, templateId, action) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to update templates.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    await api.updateGroupTemplate(
      groupId,
      templateId,
      action,
      personId,
      generateNonce()
    );
    await queryClient.invalidateQueries({
      queryKey: queryKeys.groupTemplates(groupId),
      exact: true,
    });
    if (action === "advance") {
      get().pushToast("Skipped to next occurrence", "info");
    } else if (action === "pause") {
      get().pushToast("Recurring template paused", "info");
    } else {
      get().pushToast("Recurring template resumed", "success");
    }
  },

  deleteGroupTemplate: async (groupId, templateId) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to delete templates.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    await api.deleteGroupTemplate(
      groupId,
      templateId,
      personId,
      generateNonce()
    );
    await queryClient.invalidateQueries({
      queryKey: queryKeys.groupTemplates(groupId),
      exact: true,
    });
    get().pushToast("Recurring template removed", "info");
  },

  postRecurringTemplate: async (groupId, template) => {
    if (!navigator.onLine) {
      throw new Error("You are offline — reconnect to post recurring expense.");
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      throw new Error("Please join the group first.");
    }
    const d = new Date();
    const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const resolvedSplits = resolveTemplateInrSplits(template);
    await get().addExpense({
      groupId,
      title: template.title,
      amount: template.amount,
      paidBy: template.paidBy || personId,
      category: template.category,
      expenseDate: todayYmd,
      notes: template.notes,
      splits: resolvedSplits,
    });
    await api.updateGroupTemplate(
      groupId,
      template.id,
      "advance",
      personId,
      generateNonce()
    );
    await queryClient.invalidateQueries({
      queryKey: queryKeys.groupTemplates(groupId),
      exact: true,
    });
  },
});
