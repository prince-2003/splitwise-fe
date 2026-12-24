import { isActiveExpense } from "@/domain/ledger/balances";
import type { Expense } from "@/domain/types";

const latestFlag = (e: Expense, me: string) =>
  Math.max(
    ...(e.disputes ?? [])
      .filter((d) => d.by !== me)
      .map((d) => Date.parse(d.createdAt) || 0)
  );

/** Active expenses I created that someone else has flagged, newest flag first. */
export function flaggedForMe(
  expenses: Expense[],
  currentUserId: string
): Expense[] {
  if (!currentUserId) return [];
  return expenses
    .filter(
      (e) =>
        isActiveExpense(e) &&
        (e.createdBy || e.paidBy) === currentUserId &&
        e.disputes?.some((d) => d.by !== currentUserId)
    )
    .sort((a, b) => latestFlag(b, currentUserId) - latestFlag(a, currentUserId));
}
