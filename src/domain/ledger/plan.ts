import { computeSimplifiedDebts, countingPending } from "@/domain/ledger/balances";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import type { Expense, Group, Settlement } from "@/domain/types";

/** Who pays whom in one group. Every screen uses this, so none of them can disagree. */
export function paymentPlan(group: Group, expenses: Expense[], settlements: Settlement[]) {
  return computeSimplifiedDebts(
    computeGroupBalancesWithKitty(group, expenses, settlements).balances
  );
}

/**
 * What a friend owes `me` in one group (negative: `me` owes them), with pending payments counted
 * as sent. `waiting`: nothing left to send, but a payment is not confirmed yet.
 */
export function friendBalance(
  group: Group,
  expenses: Expense[],
  settlements: Settlement[],
  me: string,
  friend: string
): { net: number; waiting: boolean } {
  const between = (list: Settlement[]) =>
    paymentPlan(group, expenses, list).reduce((sum, e) => {
      if (e.from === friend && e.to === me) return sum + Math.round(e.amount * 100);
      if (e.from === me && e.to === friend) return sum - Math.round(e.amount * 100);
      return sum;
    }, 0) / 100;
  const net = between(countingPending(settlements));
  return { net, waiting: net === 0 && between(settlements) !== 0 };
}
