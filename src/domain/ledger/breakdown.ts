import {
  computeGroupBalances,
  getUserImpactOnExpense,
  isActiveExpense,
  settlementStatusOf,
  shareOf,
  toPaise,
} from "@/domain/ledger/balances";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import type { Expense, Group, Settlement } from "@/domain/types";

/** One person's balance in a group, taken apart: paid − share + sent − received + kitty = balance. */
export function balanceBreakdown(
  group: Group,
  expenses: Expense[],
  settlements: Settlement[],
  me: string
) {
  let share = 0;
  let paid = 0;
  let sent = 0;
  let received = 0;
  let pendingSent = 0;
  const items: { expense: Expense; impact: number }[] = [];
  for (const expense of expenses) {
    if (!isActiveExpense(expense)) continue;
    share += toPaise(shareOf(expense.splits, me) ?? 0);
    if (expense.paidBy === me) paid += toPaise(expense.amount);
    const impact = getUserImpactOnExpense(expense, me);
    if (impact !== 0) items.push({ expense, impact });
  }
  for (const st of settlements) {
    const status = settlementStatusOf(st);
    if (status === "pending" && st.from === me) pendingSent += toPaise(st.amount);
    if (status !== "confirmed") continue;
    if (st.from === me) sent += toPaise(st.amount);
    if (st.to === me) received += toPaise(st.amount);
  }
  const balance = computeGroupBalancesWithKitty(group, expenses, settlements).balances[me] ?? 0;
  const raw = computeGroupBalances(group.memberIds, expenses, settlements)[me] ?? 0;
  items.sort((a, b) => b.expense.date.localeCompare(a.expense.date));
  return {
    share: share / 100,
    paid: paid / 100,
    sent: sent / 100,
    received: received / 100,
    pendingSent: pendingSent / 100,
    kitty: (toPaise(balance) - toPaise(raw)) / 100,
    balance,
    items,
  };
}

/** Expenses where one of the two paid and the other had a share. Positive: the friend's share of yours. */
export function expensesBetween(expenses: Expense[], me: string, friend: string) {
  return expenses
    .flatMap((expense) => {
      if (!isActiveExpense(expense) || expense.source === "kitty") return [];
      if (expense.kind && expense.kind !== "standard") return [];
      const youPaid = expense.paidBy === me;
      if (!youPaid && expense.paidBy !== friend) return [];
      const share = shareOf(expense.splits, youPaid ? friend : me);
      return share ? [{ expense, youPaid, share }] : [];
    })
    .sort((a, b) => b.expense.date.localeCompare(a.expense.date));
}
