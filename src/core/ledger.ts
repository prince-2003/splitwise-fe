import type {
  DebtEdge,
  Expense,
  Person,
  Settlement,
  SplitMethod,
} from "@/core/types";

export interface SplitPreviewInput {
  splitMethod: SplitMethod;
  activeMemberIds: string[];
  amount: number;
  exactValues?: Record<string, string>;
  pctValues?: Record<string, string>;
  shareValues?: Record<string, string>;
}

export interface SplitPreviewResult {
  splits: { personId: string; share: number }[];
  isValid: boolean;
  remainingOk: boolean;
  statusLabel: string;
}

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
 * Distributes `totalAmount` evenly across `memberIds` using integer cents,
 * assigning remainder cents (+0.01) to the earliest members.
 */
export function buildEvenExactMap(
  memberIds: string[],
  totalAmount: number
): Record<string, string> {
  const map: Record<string, string> = {};
  if (memberIds.length === 0 || totalAmount <= 0) return map;
  const totalCents = Math.round(totalAmount * 100);
  const baseCents = Math.floor(totalCents / memberIds.length);
  let remainderCents = totalCents - baseCents * memberIds.length;
  for (const id of memberIds) {
    const cents = baseCents + (remainderCents > 0 ? 1 : 0);
    if (remainderCents > 0) remainderCents -= 1;
    map[id] = (cents / 100).toFixed(2);
  }
  return map;
}

/**
 * Distributes 100.00% (10,000 basis points) evenly across `memberIds`,
 * assigning remainder basis points (+0.01%) to the earliest members.
 */
export function buildEvenPctMap(memberIds: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  if (memberIds.length === 0) return map;
  const totalBps = 10000;
  const baseBps = Math.floor(totalBps / memberIds.length);
  let remainderBps = totalBps - baseBps * memberIds.length;
  for (const id of memberIds) {
    const bps = baseBps + (remainderBps > 0 ? 1 : 0);
    if (remainderBps > 0) remainderBps -= 1;
    map[id] = (bps / 100).toFixed(2);
  }
  return map;
}

/**
 * Pure split allocation calculator supporting equal, exact, percentage, and shares
 * modes with integer-cent precision and remainder cent assignment.
 */
export function computeSplitPreview({
  splitMethod,
  activeMemberIds,
  amount,
  exactValues = {},
  pctValues = {},
  shareValues = {},
}: SplitPreviewInput): SplitPreviewResult {
  const result: { personId: string; share: number }[] = [];
  const amountCents = Math.round(amount * 100);

  if (splitMethod === "equal") {
    const count = activeMemberIds.length;
    if (count > 0 && amountCents > 0) {
      const baseCents = Math.floor(amountCents / count);
      let remainderCents = amountCents - baseCents * count;
      for (const id of activeMemberIds) {
        const extra = remainderCents > 0 ? 1 : 0;
        if (remainderCents > 0) remainderCents -= 1;
        result.push({
          personId: id,
          share: (baseCents + extra) / 100,
        });
      }
    }
    return {
      splits: result,
      isValid: count > 0 && amountCents > 0,
      statusLabel:
        count > 0 && amountCents > 0
          ? `${formatINR(amount / count)} / person`
          : "Select members",
      remainingOk: true,
    };
  }

  if (splitMethod === "exact") {
    let sumCents = 0;
    for (const id of activeMemberIds) {
      const cents = Math.round((parseFloat(exactValues[id] || "0") || 0) * 100);
      const val = cents / 100;
      sumCents += cents;
      if (val > 0) result.push({ personId: id, share: val });
    }
    const diff = (amountCents - sumCents) / 100;
    const ok = amountCents > 0 && sumCents === amountCents && result.length > 0;
    return {
      splits: result,
      isValid: ok,
      remainingOk: sumCents === amountCents,
      statusLabel:
        sumCents === amountCents
          ? "Allocated 100%"
          : diff > 0
            ? `${formatINR(diff)} remaining`
            : `${formatINR(Math.abs(diff))} over`,
    };
  }

  if (splitMethod === "percentage") {
    let pctSum = 0;
    const positiveIds = activeMemberIds.filter(
      (id) => (parseFloat(pctValues[id] || "0") || 0) > 0
    );
    for (const id of activeMemberIds) {
      const pct = parseFloat(pctValues[id] || "0") || 0;
      pctSum = Math.round((pctSum + pct) * 100) / 100;
    }
    let allocatedCents = 0;
    positiveIds.forEach((id, idx) => {
      const pct = parseFloat(pctValues[id] || "0") || 0;
      const isLast = idx === positiveIds.length - 1;
      const shareCents = isLast
        ? Math.max(0, amountCents - allocatedCents)
        : Math.round((amountCents * pct) / 100);
      allocatedCents += shareCents;
      result.push({ personId: id, share: shareCents / 100 });
    });
    const diffPct = Math.round((100 - pctSum) * 100) / 100;
    const ok =
      amountCents > 0 &&
      Math.abs(diffPct) <= 0.01 &&
      allocatedCents === amountCents &&
      result.length > 0;
    return {
      splits: result,
      isValid: ok,
      remainingOk: Math.abs(diffPct) <= 0.01,
      statusLabel:
        Math.abs(diffPct) <= 0.01
          ? "100% allocated"
          : diffPct > 0
            ? `${diffPct}% remaining`
            : `${Math.abs(diffPct)}% over`,
    };
  }

  const positiveShareIds = activeMemberIds.filter(
    (id) => (parseFloat(shareValues[id] || "0") || 0) > 0
  );
  let totalShares = 0;
  for (const id of positiveShareIds) {
    totalShares += parseFloat(shareValues[id] || "0") || 0;
  }
  if (totalShares > 0 && amountCents > 0) {
    let allocatedCents = 0;
    positiveShareIds.forEach((id, idx) => {
      const sh = parseFloat(shareValues[id] || "0") || 0;
      const isLast = idx === positiveShareIds.length - 1;
      const shareCents = isLast
        ? Math.max(0, amountCents - allocatedCents)
        : Math.round((amountCents * sh) / totalShares);
      allocatedCents += shareCents;
      result.push({ personId: id, share: shareCents / 100 });
    });
  }
  return {
    splits: result,
    isValid: totalShares > 0 && amountCents > 0 && result.length > 0,
    remainingOk: totalShares > 0,
    statusLabel: totalShares > 0 ? `${totalShares} total shares` : "Enter shares",
  };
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
