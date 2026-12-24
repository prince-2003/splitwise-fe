import { optimisticConfirmation } from "@/lib/ledger/mappers";
import { inferCategory, useAppStore } from "@/store";
import type { Expense, Person, Settlement } from "@/domain/types";

type PendingQueue = ReturnType<typeof useAppStore.getState>["pendingQueue"];

/** Shows queued offline changes on top of what the server last sent. */
export function applyPendingQueue(
  pendingQueue: PendingQueue,
  server: { expenses: Expense[]; settlements: Settlement[] },
  peopleMap: Map<string, Person>,
  userId: string,
  userName: string | undefined
) {
  let { expenses, settlements } = server;
  // Apply optimistic offline pendingQueue mutations cleanly on top of query cache
  for (const item of pendingQueue) {
    if (item.type === "ADD_EXPENSE") {
      const optimistic: Expense = {
        id: item.tempId,
        groupId: item.groupId,
        title: item.payload.description,
        amount: item.payload.amount,
        paidBy: item.payload.paid_by,
        createdBy: userId,
        createdByName: userName,
        date: item.payload.expenseDate || item.createdAt.slice(0, 10),
        category: item.payload.category || inferCategory(item.payload.description),
        splitMethod: "exact",
        ...(item.payload.notes ? { notes: item.payload.notes } : {}),
        ...(item.payload.kind ? { kind: item.payload.kind } : {}),
        ...(item.payload.source ? { source: item.payload.source } : {}),
        ...optimisticConfirmation(item.payload.paid_by, userId),
        splits: item.payload.split_details.map((s) => ({
          personId: s.id,
          name: peopleMap.get(s.id)?.name,
          share: s.share,
        })),
        createdAt: item.createdAt,
      };
      expenses = [optimistic, ...expenses];
    } else if (item.type === "UPDATE_EXPENSE") {
      expenses = expenses.map((e) =>
        e.id === item.expenseId
          ? {
              ...e,
              title: item.payload.description,
              amount: item.payload.amount,
              paidBy: item.payload.paid_by,
              lastEditedBy: userId,
              date: item.payload.expenseDate || e.date,
              category:
                item.payload.category || inferCategory(item.payload.description),
              ...(item.payload.notes !== undefined
                ? { notes: item.payload.notes }
                : {}),
              ...(item.payload.kind !== undefined
                ? { kind: item.payload.kind }
                : {}),
              ...(item.payload.source !== undefined
                ? { source: item.payload.source }
                : {}),
              ...optimisticConfirmation(item.payload.paid_by, userId),
              splits: item.payload.split_details.map((s) => ({
                personId: s.id,
                name: peopleMap.get(s.id)?.name,
                share: s.share,
              })),
            }
          : e
      );
    } else if (item.type === "DELETE_EXPENSE") {
      expenses = expenses.filter((e) => e.id !== item.expenseId);
    } else if (item.type === "RECORD_SETTLEMENT") {
      const optimisticStl: Settlement = {
        id: item.tempId,
        groupId: item.groupId,
        from: item.payload.from || item.from || userId,
        to: item.payload.to,
        amount: item.payload.amount,
        date: item.createdAt.slice(0, 10),
        settledAt: item.createdAt,
        note: item.payload.note,
        // Queued debtor payments replay as pending; a receiver-recorded one confirms on sync.
        // Either way nothing moves balances until the server says so.
        status: "pending",
        recordedBy: userId,
      };
      settlements = [optimisticStl, ...settlements];
    }
  }

  return { expenses, settlements };
}
