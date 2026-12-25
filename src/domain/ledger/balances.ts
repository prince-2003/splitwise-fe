import { paiseToRupees, rupeesToPaise } from "@/contract";
import type { DebtEdge, Expense, ExpenseSplit, ExpenseStatus, Person, Settlement, SettlementStatus } from "@/domain/types";

export function toPaise(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return rupeesToPaise(amount);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return paiseToRupees(paise);
}

/** Legacy settlement rows (no status) were applied immediately → confirmed. */
export function settlementStatusOf(st: Pick<Settlement, "status">): SettlementStatus {
  return st.status ?? "confirmed";
}

/** Only confirmed settlements move balances; pending/rejected/cancelled/voided never do. */
export function isAppliedSettlement(st: Pick<Settlement, "status">): boolean {
  return settlementStatusOf(st) === "confirmed";
}

/**
 * For suggesting payments only: a pending payment counts as sent, so nobody is asked to send it
 * again (to the same or another person). Balances still move only on confirmation.
 */
export function countingPending(settlements: Settlement[]): Settlement[] {
  return settlements.map((st) =>
    settlementStatusOf(st) === "pending" ? { ...st, status: "confirmed" } : st
  );
}

/** Sum (₹) of pending settlements from `from` to `to` in a group, awaiting `to`'s confirmation. */
export function pendingSettlementAmount(
  settlements: Settlement[],
  groupId: string,
  from: string,
  to: string
): number {
  let paise = 0;
  for (const st of settlements) {
    if (
      st.groupId === groupId &&
      st.from === from &&
      st.to === to &&
      settlementStatusOf(st) === "pending"
    ) {
      paise += toPaise(st.amount);
    }
  }
  return paise / 100;
}

/** Legacy expenses (no status) already count toward balances → active. */
export function expenseStatusOf(exp: Pick<Expense, "status">): ExpenseStatus {
  return exp.status === "pending" || exp.status === "rejected" ? exp.status : "active";
}

/** Only active expenses move balances, totals or the kitty; pending/rejected never do. */
export function isActiveExpense(exp: Pick<Expense, "status">): boolean {
  return expenseStatusOf(exp) === "active";
}

/** What each person's share and payments are. Kitty top-ups and refunds move money, they don't spend it. */
export function computeMemberSpend(expenses: Expense[]) {
  const share: Record<string, number> = {};
  const paid: Record<string, number> = {};
  let totalPaise = 0;
  let kittyPaise = 0;
  for (const exp of expenses) {
    if (!isActiveExpense(exp) || (exp.kind && exp.kind !== "standard")) continue;
    const amount = rupeesToPaise(exp.amount);
    totalPaise += amount;
    if (exp.source === "kitty") kittyPaise += amount;
    else paid[exp.paidBy] = (paid[exp.paidBy] ?? 0) + amount;
    for (const s of exp.splits) {
      share[s.personId] = (share[s.personId] ?? 0) + rupeesToPaise(s.share);
    }
  }
  return { totalPaise, kittyPaise, share, paid };
}

/** Active expense whose payer or a participant left the group or deleted their account: server rejects edit/delete/flag. */
export function isExpenseLocked(
  exp: Pick<Expense, "status" | "paidBy" | "splits">,
  memberIds: string[],
  people: Pick<Person, "id" | "deleted">[]
): boolean {
  if (!isActiveExpense(exp)) return false;
  const gone = (id: string) =>
    !memberIds.includes(id) || people.some((p) => p.id === id && p.deleted);
  return gone(exp.paidBy) || exp.splits.some((s) => gone(s.personId));
}

/**
 * Computes net balance for every member in a group using integer paise.
 * Positive = owed money; Negative = owes money.
 */
export function computeGroupBalances(
  memberIds: string[],
  expenses: Expense[],
  settlements: Settlement[]
): Record<string, number> {
  const balancesPaise: Record<string, number> = {};
  for (const id of memberIds) balancesPaise[id] = 0;

  for (const exp of expenses) {
    if (!isActiveExpense(exp)) continue;
    balancesPaise[exp.paidBy] =
      (balancesPaise[exp.paidBy] ?? 0) + toPaise(exp.amount);
    for (const s of exp.splits) {
      balancesPaise[s.personId] =
        (balancesPaise[s.personId] ?? 0) - toPaise(s.share);
    }
  }

  for (const st of settlements) {
    if (!isAppliedSettlement(st)) continue;
    const amtPaise = toPaise(st.amount);
    balancesPaise[st.from] = (balancesPaise[st.from] ?? 0) + amtPaise;
    balancesPaise[st.to] = (balancesPaise[st.to] ?? 0) - amtPaise;
  }

  const balances: Record<string, number> = {};
  for (const [id, paise] of Object.entries(balancesPaise)) {
    balances[id] = paise === 0 ? 0 : paise / 100;
  }
  return balances;
}

/** One person's share, or undefined if they are not in the split. Sums it: old expenses can list a person twice. */
export function shareOf(splits: ExpenseSplit[], personId: string): number | undefined {
  const own = splits.filter((s) => s.personId === personId);
  return own.length > 0
    ? own.reduce((sum, s) => sum + toPaise(s.share), 0) / 100
    : undefined;
}

/**
 * Computes the user's net impact on a single expense.
 */
export function getUserImpactOnExpense(expense: Expense, userId: string): number {
  const paidPaise = expense.paidBy === userId ? toPaise(expense.amount) : 0;
  const diffPaise = paidPaise - toPaise(shareOf(expense.splits, userId) ?? 0);
  return diffPaise === 0 ? 0 : diffPaise / 100;
}

/**
 * Computes simplified minimum-transaction debts from net balances using integer paise.
 */
export function computeSimplifiedDebts(balances: Record<string, number>): DebtEdge[] {
  const debtors: { id: string; paise: number }[] = [];
  const creditors: { id: string; paise: number }[] = [];

  for (const [id, bal] of Object.entries(balances)) {
    const paise = toPaise(bal);
    if (paise <= -1) debtors.push({ id, paise: -paise });
    else if (paise >= 1) creditors.push({ id, paise });
  }

  debtors.sort((a, b) => b.paise - a.paise);
  creditors.sort((a, b) => b.paise - a.paise);

  const edges: DebtEdge[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    const d = debtors[0];
    const c = creditors[0];
    const amtPaise = Math.min(d.paise, c.paise);

    if (amtPaise >= 1) {
      edges.push({ from: d.id, to: c.id, amount: amtPaise / 100 });
    }

    d.paise -= amtPaise;
    c.paise -= amtPaise;

    if (d.paise < 1) debtors.shift();
    if (c.paise < 1) creditors.shift();
  }

  return edges;
}

/**
 * Computes direct pairwise debts (when "Simplify Debts" is OFF) using integer paise.
 */
export function computeDirectDebts(
  expenses: Expense[],
  settlements: Settlement[]
): DebtEdge[] {
  const pairNetPaise: Record<string, number> = {};
  const addFlow = (from: string, to: string, amountPaise: number) => {
    if (from === to || amountPaise <= 0) return;
    const [a, b] = from < to ? [from, to] : [to, from];
    const key = `${a}__${b}`;
    // positive means `a` owes `b`; negative means `b` owes `a`
    pairNetPaise[key] =
      (pairNetPaise[key] ?? 0) + (from === a ? amountPaise : -amountPaise);
  };

  for (const exp of expenses) {
    if (!isActiveExpense(exp)) continue;
    for (const s of exp.splits) {
      if (s.personId !== exp.paidBy) {
        addFlow(s.personId, exp.paidBy, toPaise(s.share));
      }
    }
  }

  for (const st of settlements) {
    if (!isAppliedSettlement(st)) continue;
    // Settlement reduces debt from `st.from` -> `st.to`
    addFlow(st.to, st.from, toPaise(st.amount));
  }

  const edges: { from: string; to: string; paise: number }[] = [];
  for (const [key, netPaise] of Object.entries(pairNetPaise)) {
    if (Math.abs(netPaise) < 1) continue;
    const [a, b] = key.split("__");
    if (netPaise > 0) edges.push({ from: a, to: b, paise: netPaise });
    else edges.push({ from: b, to: a, paise: -netPaise });
  }
  return edges
    .sort((x, y) => y.paise - x.paise)
    .map(({ from, to, paise }) => ({ from, to, amount: paise / 100 }));
}
