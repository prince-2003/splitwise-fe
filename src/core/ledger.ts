import type {
  DebtEdge,
  Expense,
  ExpenseStatus,
  Person,
  RecurringTemplate,
  Settlement,
  SettlementStatus,
  SplitMethod,
  TemplateCadence,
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
  const isoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
  const midnightUtc = /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/i.test(dateStr);
  const normalized =
    isoDateOnly || midnightUtc ? `${dateStr.slice(0, 10)}T12:00:00` : dateStr;
  const d = new Date(normalized);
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

export function toPaise(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

/** Legacy settlement rows (no status) were applied immediately → confirmed. */
export function settlementStatusOf(st: Pick<Settlement, "status">): SettlementStatus {
  return st.status ?? "confirmed";
}

/** Only confirmed settlements move balances; pending/rejected/cancelled/voided never do. */
export function isAppliedSettlement(st: Pick<Settlement, "status">): boolean {
  return settlementStatusOf(st) === "confirmed";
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

/**
 * Computes the user's net impact on a single expense.
 */
export function getUserImpactOnExpense(expense: Expense, userId: string): number {
  const paidPaise = expense.paidBy === userId ? toPaise(expense.amount) : 0;
  const owedShare =
    expense.splits.find((s) => s.personId === userId)?.share ?? 0;
  const diffPaise = paidPaise - toPaise(owedShare);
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

/**
 * Computes remaining Trip Kitty Pool balance in integer paise:
 * kitty_topup adds to pool; kitty-funded expenses and kitty_refund subtract from pool.
 * Pending/rejected expenses are skipped (same formula the server uses to cap refunds).
 */
export function computeKittyRemainingPaise(expenses: Expense[]): number {
  let remainingPaise = 0;
  for (const exp of expenses) {
    if (!isActiveExpense(exp)) continue;
    const amtPaise = toPaise(exp.amount);
    if (exp.kind === "kitty_topup") {
      remainingPaise += amtPaise;
    } else if (exp.kind === "kitty_refund") {
      remainingPaise -= amtPaise;
    } else if (exp.source === "kitty") {
      remainingPaise -= amtPaise;
    }
  }
  return remainingPaise;
}

export interface KittyExpenseCheckInput {
  kind?: Expense["kind"];
  source?: Expense["source"];
  paidBy: string;
  /** The person saving the expense. */
  requesterId: string;
  kittyEnabled?: boolean;
  kittyHolderId?: string | null;
  splits: { personId: string; share: number }[];
  amount: number;
}

/**
 * Client mirror of the server's trip-kitty rules (the server stays authoritative).
 * Returns a user-facing message, or null when the expense is allowed.
 */
export function kittyExpenseError(input: KittyExpenseCheckInput): string | null {
  const kind = input.kind ?? "standard";
  const source = input.source ?? "personal";
  if (kind === "standard" && source !== "kitty") return null;
  const holder = input.kittyHolderId || "";
  if (!input.kittyEnabled || !holder) {
    return "The trip kitty isn't set up for this group. Ask the group owner to enable it and choose a holder.";
  }
  if (kind === "kitty_topup") {
    if (source === "kitty") return "A kitty top-up can't be paid from the kitty itself.";
    if (input.paidBy !== input.requesterId) {
      return "You can only top up the kitty with your own money — you must be the payer.";
    }
    if (input.paidBy === holder) return "The kitty holder can't top up the kitty to themselves.";
    const nonZero = input.splits.filter((s) => toPaise(s.share) !== 0);
    if (
      nonZero.length !== 1 ||
      nonZero[0].personId !== holder ||
      toPaise(nonZero[0].share) !== toPaise(input.amount)
    ) {
      return "A kitty top-up must be split 100% to the kitty holder.";
    }
    return null;
  }
  if (input.requesterId !== holder) {
    return kind === "kitty_refund"
      ? "Only the kitty holder can refund the kitty."
      : "Only the kitty holder can pay from the kitty.";
  }
  if (input.paidBy !== holder) {
    return "Kitty payments and refunds must be paid by the kitty holder.";
  }
  return null;
}

/**
 * Computes remaining Trip Kitty Pool balance in INR using integer-paise math.
 */
export function computeKittyPoolBalance(expenses: Expense[]): number {
  const paise = computeKittyRemainingPaise(expenses);
  return paise === 0 ? 0 : paise / 100;
}

/**
 * Returns true if an active recurring template is due on or before the end of today.
 */
export function isRecurringTemplateDue(
  template: Pick<RecurringTemplate, "paused" | "nextDueDate">,
  now: Date = new Date()
): boolean {
  if (template.paused || !template.nextDueDate) return false;
  const raw = String(template.nextDueDate).trim();
  const ymdMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (ymdMatch) {
    const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(now.getDate()).padStart(2, "0")}`;
    return ymdMatch[1] <= todayYmd;
  }
  const due = new Date(raw);
  if (Number.isNaN(due.getTime())) return false;
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  return due <= endOfToday;
}

/**
 * Computes the next monthly due date (YYYY-MM-DD) clamped to day 1..28.
 */
export function computeNextMonthlyDueDate(
  baseYmd: string,
  dayOfMonth: number
): string {
  const clampedDay = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
  const parsed = new Date(`${baseYmd.slice(0, 10)}T00:00:00`);
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const nextMonth = new Date(base.getFullYear(), base.getMonth() + 1, clampedDay);
  const y = nextMonth.getFullYear();
  const m = String(nextMonth.getMonth() + 1).padStart(2, "0");
  const d = String(nextMonth.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Computes the next due date (YYYY-MM-DD) for a weekly or monthly template.
 */
export function computeNextDueDate(
  baseYmd: string,
  cadence: TemplateCadence,
  dayOfMonth: number
): string {
  if (cadence === "weekly") {
    const parsed = new Date(`${baseYmd.slice(0, 10)}T00:00:00`);
    const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    const nextWeek = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 7);
    const y = nextWeek.getFullYear();
    const m = String(nextWeek.getMonth() + 1).padStart(2, "0");
    const d = String(nextWeek.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return computeNextMonthlyDueDate(baseYmd, dayOfMonth);
}

/**
 * Resolves a RecurringTemplate's splitMethod & split definitions into exact INR shares
 * summing to template.amount with integer-paise precision.
 */
export function resolveTemplateInrSplits(
  template: Pick<RecurringTemplate, "amount" | "splitMethod" | "splits">
): { personId: string; share: number }[] {
  const memberIds = template.splits.map((s) => s.personId);
  if (memberIds.length === 0) return [];
  const amountPaise = toPaise(template.amount);
  const splitSumPaise = template.splits.reduce(
    (sum, s) => sum + toPaise(s.share),
    0
  );

  if (template.splitMethod === "exact") {
    return template.splits.map((s) => ({
      personId: s.personId,
      share: s.share,
    }));
  }

  if (template.splitMethod === "equal") {
    if (splitSumPaise === amountPaise) {
      return template.splits.map((s) => ({
        personId: s.personId,
        share: s.share,
      }));
    }
    return computeSplitPreview({
      splitMethod: "equal",
      activeMemberIds: memberIds,
      amount: template.amount,
    }).splits;
  }

  if (template.splitMethod === "percentage") {
    const pctValues: Record<string, string> = {};
    for (const s of template.splits) pctValues[s.personId] = String(s.share);
    return computeSplitPreview({
      splitMethod: "percentage",
      activeMemberIds: memberIds,
      amount: template.amount,
      pctValues,
    }).splits;
  }

  const shareValues: Record<string, string> = {};
  for (const s of template.splits) shareValues[s.personId] = String(s.share);
  return computeSplitPreview({
    splitMethod: "shares",
    activeMemberIds: memberIds,
    amount: template.amount,
    shareValues,
  }).splits;
}
