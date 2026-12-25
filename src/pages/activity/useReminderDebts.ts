import { useMemo } from "react";
import {
  computeDirectDebts,
  computeSimplifiedDebts,
  countingPending,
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
  const { currentDebtByNudge, awaitingNudgeIds } = useMemo(() => {
    const out = new Map<string, number | null>();
    const awaiting = new Set<string>();
    const result = { currentDebtByNudge: out, awaitingNudgeIds: awaiting };
    if (!currentUserId || incomingReminders.length === 0) return result;
    const edgesByGroup = new Map<string, { owed: DebtEdge[]; planned: DebtEdge[] }>();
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
        const build = (list: Settlement[]) =>
          simplifyDebts
            ? computeSimplifiedDebts(
                computeGroupBalancesWithKitty(group, groupExpenses, list).balances
              )
            : computeDirectDebts(groupExpenses, list);
        edges = {
          owed: build(groupSettlements),
          planned: build(countingPending(groupSettlements)),
        };
        edgesByGroup.set(nudge.groupId, edges);
      }
      const toSender = (e: DebtEdge) => e.from === currentUserId && e.to === nudge.from;
      const amount = edges.planned.find(toSender)?.amount ?? 0;
      out.set(nudge.id, amount);
      if (amount === 0 && edges.owed.some(toSender)) awaiting.add(nudge.id);
    }
    return result;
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

  return { incomingReminders, currentDebtByNudge, awaitingNudgeIds };
}
