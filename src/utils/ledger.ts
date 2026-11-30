import type { DebtEdge, Expense, Person, Settlement } from "@/types";

export function formatINR(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: abs % 1 !== 0 ? 2 : 0,
  }).format(abs);

  if (showSign) {
    if (amount > 0.005) return `+₹${formatted}`;
    if (amount < -0.005) return `-₹${formatted}`;
  }
  return `₹${formatted}`;
}

export function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr + (dateStr.includes("T") ? "" : "T00:00:00"));
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
}

/**
 * Computes net balance for every member in a group.
 * Positive = owed money; Negative = owes money.
 */
export function computeGroupBalances(
  memberIds: string[],
  expenses: Expense[],
  settlements: Settlement[]
): Record<string, number> {
  const balances: Record<string, number> = {};
  for (const id of memberIds) balances[id] = 0;

  for (const exp of expenses) {
    balances[exp.paidBy] = (balances[exp.paidBy] ?? 0) + exp.amount;
    for (const s of exp.splits) {
      balances[s.personId] = (balances[s.personId] ?? 0) - s.share;
    }
  }

  for (const st of settlements) {
    balances[st.from] = (balances[st.from] ?? 0) + st.amount;
    balances[st.to] = (balances[st.to] ?? 0) - st.amount;
  }

  for (const id of Object.keys(balances)) {
    balances[id] = Math.round(balances[id] * 100) / 100;
  }
  return balances;
}

/**
 * Computes the user's net impact on a single expense.
 */
export function getUserImpactOnExpense(expense: Expense, userId: string): number {
  const paid = expense.paidBy === userId ? expense.amount : 0;
  const owed = expense.splits.find((s) => s.personId === userId)?.share ?? 0;
  return Math.round((paid - owed) * 100) / 100;
}

/**
 * Computes simplified minimum-transaction debts from net balances.
 */
export function computeSimplifiedDebts(balances: Record<string, number>): DebtEdge[] {
  const debtors: { id: string; amount: number }[] = [];
  const creditors: { id: string; amount: number }[] = [];

  for (const [id, bal] of Object.entries(balances)) {
    if (bal < -0.01) debtors.push({ id, amount: -bal });
    else if (bal > 0.01) creditors.push({ id, amount: bal });
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const edges: DebtEdge[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    const d = debtors[0];
    const c = creditors[0];
    const amt = Math.round(Math.min(d.amount, c.amount) * 100) / 100;

    if (amt >= 0.01) {
      edges.push({ from: d.id, to: c.id, amount: amt });
    }

    d.amount = Math.round((d.amount - amt) * 100) / 100;
    c.amount = Math.round((c.amount - amt) * 100) / 100;

    if (d.amount < 0.01) debtors.shift();
    if (c.amount < 0.01) creditors.shift();
  }

  return edges;
}

/**
 * Computes direct pairwise debts (when "Simplify Debts" is OFF).
 */
export function computeDirectDebts(
  expenses: Expense[],
  settlements: Settlement[]
): DebtEdge[] {
  const pairNet: Record<string, number> = {};
  const addFlow = (from: string, to: string, amount: number) => {
    if (from === to || amount <= 0) return;
    const [a, b] = from < to ? [from, to] : [to, from];
    const key = `${a}__${b}`;
    // positive means `a` owes `b`; negative means `b` owes `a`
    pairNet[key] = (pairNet[key] ?? 0) + (from === a ? amount : -amount);
  };

  for (const exp of expenses) {
    for (const s of exp.splits) {
      if (s.personId !== exp.paidBy) {
        addFlow(s.personId, exp.paidBy, s.share);
      }
    }
  }

  for (const st of settlements) {
    // Settlement reduces debt from `st.from` -> `st.to`
    addFlow(st.to, st.from, st.amount);
  }

  const edges: DebtEdge[] = [];
  for (const [key, net] of Object.entries(pairNet)) {
    const rounded = Math.round(net * 100) / 100;
    if (Math.abs(rounded) < 0.01) continue;
    const [a, b] = key.split("__");
    if (rounded > 0) edges.push({ from: a, to: b, amount: rounded });
    else edges.push({ from: b, to: a, amount: -rounded });
  }
  return edges.sort((x, y) => y.amount - x.amount);
}

/**
 * Generates a UPI payment deep link when a UPI VPA is provided.
 */
export function buildUpiLink(
  receiver: Person | undefined,
  amount: number,
  note: string,
  upiVpa?: string
): string | null {
  if (!upiVpa || !receiver) return null;
  const params = new URLSearchParams({
    pa: upiVpa,
    pn: receiver.name,
    am: amount.toFixed(2),
    cu: "INR",
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}
