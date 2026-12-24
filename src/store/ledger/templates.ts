import { api } from "@/lib/api";
import { resolveTemplateInrSplits } from "@/domain/ledger/recurring";
import { generateNonce } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import type { StateCreator } from "zustand";
import type { AppStore, LedgerSlice } from "@/store/types";

export const createTemplatesActions: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  Pick<
    LedgerSlice,
    | "createGroupTemplate"
    | "updateGroupTemplate"
    | "deleteGroupTemplate"
    | "postRecurringTemplate"
  >
> = (...[, get]) => ({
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
      throw new Error("You're offline. Reconnect to save a recurring template.");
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
      throw new Error("You're offline. Reconnect to update templates.");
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
      throw new Error("You're offline. Reconnect to delete templates.");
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
      throw new Error("You're offline. Reconnect to post recurring expense.");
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
