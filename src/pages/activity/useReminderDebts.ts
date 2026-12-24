import { useMemo } from "react";
import {
  computeDirectDebts,
  computeSimplifiedDebts,
} from "@/domain/ledger/balances";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import { useAppStore } from "@/store";
import type {
  DebtEdge,
  Expense,
  Group,
  PaymentNudge,
  Settlement,
} from "@/domain/types";

interface ReminderDebtOptions {
  currentUserId: string;
  nudges: PaymentNudge[];
  groupById: (id: string) => Group | undefined;
  accessibleGroupIds: Set<string>;
  incompleteGroupIds?: ReadonlySet<string>;
  expenses: Expense[];
  settlements: Settlement[];
}

/** Unread reminders addressed to the viewer, and what each one is worth now. */
export function useReminderDebts({
  currentUserId,
  nudges,
  groupById,
  accessibleGroupIds,
  incompleteGroupIds,
  expenses,
  settlements,
}: ReminderDebtOptions) {
  const simplifyDebts = useAppStore((s) => s.simplifyDebts);

  const incomingReminders = useMemo(
    () =>
      nudges
        .filter((n) => !n.kind && !n.readAt && (!currentUserId || n.to === currentUserId))
        .slice()
        .sort((a, b) =>
          a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
        ),
    [nudges, currentUserId]
  );

  // What the current user owes each reminder's sender *now*, using the same
  // debt view as the group screen. A reminder's own amount is a snapshot from
  // when it was sent and can be stale after other expenses or settlements.
  // `null` means the ledger isn't fully loaded, so fall back to the snapshot.
  const currentDebtByNudge = useMemo(() => {
    const out = new Map<string, number | null>();
    if (!currentUserId || incomingReminders.length === 0) return out;
    const edgesByGroup = new Map<string, DebtEdge[]>();
    for (const nudge of incomingReminders) {
      const group = groupById(nudge.groupId);
      const groupExpenses = expenses.filter((e) => e.groupId === nudge.groupId);
      // No group, no access, a partly loaded ledger, or nothing loaded at all:
      // we can't tell what's owed, so trust the reminder's own amount.
      if (
        !group ||
        !accessibleGroupIds.has(nudge.groupId) ||
        incompleteGroupIds?.has(nudge.groupId) ||
        groupExpenses.length === 0
      ) {
        out.set(nudge.id, null);
        continue;
      }
      let edges = edgesByGroup.get(nudge.groupId);
      if (!edges) {
        const groupSettlements = settlements.filter(
          (s) => s.groupId === nudge.groupId
        );
        edges = simplifyDebts
          ? computeSimplifiedDebts(
              computeGroupBalancesWithKitty(group, groupExpenses, groupSettlements).balances
            )
          : computeDirectDebts(groupExpenses, groupSettlements);
        edgesByGroup.set(nudge.groupId, edges);
      }
      const edge = edges.find(
        (e) => e.from === currentUserId && e.to === nudge.from
      );
      out.set(nudge.id, edge ? edge.amount : 0);
    }
    return out;
  }, [
    currentUserId,
    incomingReminders,
    groupById,
    accessibleGroupIds,
    incompleteGroupIds,
    expenses,
    settlements,
    simplifyDebts,
  ]);

  return { incomingReminders, currentDebtByNudge };
}
