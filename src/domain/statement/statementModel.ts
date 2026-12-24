import { CATEGORY_META, inferCategory } from "@/domain/categories";
import {
  computeDirectDebts,
  computeGroupBalances,
  computeMemberSpend,
  computeSimplifiedDebts,
  expenseStatusOf,
  fromPaise,
  isActiveExpense,
  isAppliedSettlement,
  toPaise,
} from "@/domain/ledger/balances";
import {
  computeGroupBalancesWithKitty,
  computeKittyPoolBalance,
} from "@/domain/ledger/kitty";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

/**
 * A group statement: every number a PDF or spreadsheet export shows, computed
 * once from the ledger in integer paise so the two formats can never disagree
 * with each other or with the in-app balances.
 */

export interface StatementMember {
  id: string;
  name: string;
  isYou: boolean;
  deleted: boolean;
  upiId: string | null;
  /** What they paid out of pocket for group expenses (kitty top-ups included). */
  paid: number;
  /** Their share of the group's costs. */
  share: number;
  /** Confirmed settlement money they sent / received. */
  settledOut: number;
  settledIn: number;
  /** Same number the app shows: positive = is owed, negative = owes. */
  net: number;
}

export interface StatementTransfer {
  from: string;
  to: string;
  fromName: string;
  toName: string;
  amount: number;
  /** Payee's UPI ID so the payer can pay straight from the printout. */
  toUpiId: string | null;
}

export interface StatementCategory {
  category: string;
  label: string;
  amount: number;
  count: number;
  /** 0–100, of total spend. */
  pct: number;
}

export type StatementRowKind = "expense" | "kitty_topup" | "kitty_refund";

export interface StatementExpenseRow {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  kind: StatementRowKind;
  categoryLabel: string;
  paidById: string;
  paidByName: string;
  amount: number;
  /** "Kitty" when paid from the pool. */
  fundedBy: "personal" | "kitty";
  /** Current user's share of this row, null when they aren't in the split. */
  yourShare: number | null;
  /** Per-member effect on balance: paid minus share (sums to 0 per row). */
  netByMember: Record<string, number>;
  splitSummary: string;
  notes: string;
}

export interface StatementMonth {
  /** YYYY-MM */
  key: string;
  /** e.g. "December 2026" */
  label: string;
  /** Spend in the month (kitty movements excluded). */
  spend: number;
  rows: StatementExpenseRow[];
}

export interface StatementSettlementRow {
  id: string;
  date: string;
  from: string;
  to: string;
  fromName: string;
  toName: string;
  amount: number;
  note: string;
}

export interface GroupStatement {
  group: {
    id: string;
    name: string;
    isDirect: boolean;
    archived: boolean;
    memberCount: number;
  };
  generatedAt: Date;
  /** First and last activity dates (YYYY-MM-DD), null for an empty ledger. */
  periodStart: string | null;
  periodEnd: string | null;
  simplified: boolean;
  totals: {
    /** Real spending: active standard expenses (kitty top-ups/refunds are transfers, not spend). */
    spend: number;
    expenseCount: number;
    perHead: number;
    settled: number;
    settlementCount: number;
    /** Money still to move to square everyone up. */
    outstanding: number;
    largestExpense: { title: string; amount: number; date: string } | null;
  };
  you: StatementMember | null;
  /** Your share of and payments for real spending, as the group page shows them. */
  yourSpend: { share: number; paid: number } | null;
  members: StatementMember[];
  transfers: StatementTransfer[];
  categories: StatementCategory[];
  months: StatementMonth[];
  settlements: StatementSettlementRow[];
  /** Expenses awaiting a payer's confirmation; listed nowhere else and not in any total. */
  pending: { count: number; amount: number };
  kittyBalance: number | null;
  allSettled: boolean;
}

export interface BuildStatementInput {
  group: Group;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  currentUserId?: string;
  /** Match the group's "Simplify" toggle so the statement shows the same plan as the app. */
  simplify?: boolean;
  now?: Date;
}

const MONTH_FMT = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function ymd(value: string | undefined | null): string {
  return (value || "").slice(0, 10);
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return key || "Undated";
  return MONTH_FMT.format(new Date(Date.UTC(y, m - 1, 1)));
}

function rowKind(e: Expense): StatementRowKind {
  if (e.kind === "kitty_topup") return "kitty_topup";
  if (e.kind === "kitty_refund") return "kitty_refund";
  return "expense";
}

function isSpend(e: Expense): boolean {
  return rowKind(e) === "expense";
}

export function buildGroupStatement({
  group,
  people,
  expenses,
  settlements,
  currentUserId = "",
  simplify = true,
  now = new Date(),
}: BuildStatementInput): GroupStatement {
  const byId = new Map(people.map((p) => [p.id, p]));
  const nameOf = (id: string): string => {
    const p = byId.get(id);
    if (!p) return "Former member";
    if (p.deleted) return "Deleted user";
    return p.name || "Member";
  };
  const labelOf = (id: string): string =>
    currentUserId && id === currentUserId ? `${nameOf(id)} (you)` : nameOf(id);

  const groupExpenses = expenses.filter((e) => e.groupId === group.id);
  const active = groupExpenses.filter(isActiveExpense);
  const pendingRows = groupExpenses.filter(
    (e) => expenseStatusOf(e) === "pending"
  );
  const applied = settlements.filter(
    (s) => s.groupId === group.id && isAppliedSettlement(s)
  );

  // Everyone who ever touched the ledger, so former members still reconcile.
  const memberIds = new Set<string>(group.memberIds);
  for (const e of active) {
    memberIds.add(e.paidBy);
    for (const s of e.splits) memberIds.add(s.personId);
  }
  for (const s of applied) {
    memberIds.add(s.from);
    memberIds.add(s.to);
  }

  const paid: Record<string, number> = {};
  const share: Record<string, number> = {};
  const out: Record<string, number> = {};
  const inn: Record<string, number> = {};
  for (const id of memberIds) paid[id] = share[id] = out[id] = inn[id] = 0;

  for (const e of active) {
    paid[e.paidBy] += toPaise(e.amount);
    for (const s of e.splits) share[s.personId] += toPaise(s.share);
  }
  for (const s of applied) {
    out[s.from] += toPaise(s.amount);
    inn[s.to] += toPaise(s.amount);
  }

  const balances = computeGroupBalances([...memberIds], active, applied);

  const members: StatementMember[] = [...memberIds]
    .map((id) => {
      const p = byId.get(id);
      return {
        id,
        name: labelOf(id),
        isYou: Boolean(currentUserId) && id === currentUserId,
        deleted: Boolean(p?.deleted),
        upiId: p?.deleted ? null : (p?.upiId ?? null),
        paid: fromPaise(paid[id]),
        share: fromPaise(share[id]),
        settledOut: fromPaise(out[id]),
        settledIn: fromPaise(inn[id]),
        net: balances[id] ?? 0,
      };
    })
    // Hide people with no footprint at all (e.g. invited, never involved).
    .filter(
      (m) =>
        group.memberIds.includes(m.id) ||
        m.paid !== 0 ||
        m.share !== 0 ||
        m.settledOut !== 0 ||
        m.settledIn !== 0
    )
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));

  const edges = simplify
    ? computeSimplifiedDebts(computeGroupBalancesWithKitty(group, active, applied).balances)
    : computeDirectDebts(active, applied);
  const transfers: StatementTransfer[] = edges.map((d) => ({
    from: d.from,
    to: d.to,
    fromName: labelOf(d.from),
    toName: labelOf(d.to),
    amount: d.amount,
    toUpiId: byId.get(d.to)?.deleted ? null : (byId.get(d.to)?.upiId ?? null),
  }));

  const spendRows = active.filter(isSpend);
  const spendPaise = spendRows.reduce((sum, e) => sum + toPaise(e.amount), 0);

  const catPaise = new Map<string, { paise: number; count: number }>();
  for (const e of spendRows) {
    const cat = e.category || inferCategory(e.title);
    const cur = catPaise.get(cat) ?? { paise: 0, count: 0 };
    cur.paise += toPaise(e.amount);
    cur.count += 1;
    catPaise.set(cat, cur);
  }
  const categories: StatementCategory[] = [...catPaise.entries()]
    .map(([category, v]) => ({
      category,
      label: CATEGORY_META[category as keyof typeof CATEGORY_META]?.label ?? category,
      amount: fromPaise(v.paise),
      count: v.count,
      pct: spendPaise > 0 ? Math.round((v.paise / spendPaise) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const sortedActive = active
    .slice()
    .sort(
      (a, b) =>
        ymd(a.date || a.createdAt).localeCompare(ymd(b.date || b.createdAt)) ||
        (a.createdAt || "").localeCompare(b.createdAt || "")
    );

  const monthMap = new Map<string, StatementMonth>();
  for (const e of sortedActive) {
    const date = ymd(e.date || e.createdAt);
    const key = date.slice(0, 7);
    let month = monthMap.get(key);
    if (!month) {
      month = { key, label: monthLabel(key), spend: 0, rows: [] };
      monthMap.set(key, month);
    }
    const netPaise: Record<string, number> = {};
    netPaise[e.paidBy] = (netPaise[e.paidBy] ?? 0) + toPaise(e.amount);
    for (const s of e.splits) {
      netPaise[s.personId] = (netPaise[s.personId] ?? 0) - toPaise(s.share);
    }
    const netByMember: Record<string, number> = {};
    for (const [id, p] of Object.entries(netPaise)) netByMember[id] = fromPaise(p);

    const mine = currentUserId
      ? e.splits.find((s) => s.personId === currentUserId)
      : undefined;
    const cat = e.category || inferCategory(e.title);
    const kind = rowKind(e);
    month.rows.push({
      id: e.id,
      date,
      title: e.title,
      kind,
      categoryLabel:
        kind === "kitty_topup"
          ? "Kitty top-up"
          : kind === "kitty_refund"
            ? "Kitty refund"
            : (CATEGORY_META[cat]?.label ?? cat),
      paidById: e.paidBy,
      paidByName: e.source === "kitty" ? "Kitty" : labelOf(e.paidBy),
      amount: e.amount,
      fundedBy: e.source === "kitty" ? "kitty" : "personal",
      yourShare: mine ? mine.share : null,
      netByMember,
      splitSummary: e.splits
        .map((s) => `${labelOf(s.personId)}: ${s.share.toFixed(2)}`)
        .join(" | "),
      notes: e.notes ?? "",
    });
    if (kind === "expense") month.spend = fromPaise(toPaise(month.spend) + toPaise(e.amount));
  }
  const months = [...monthMap.values()];

  const settlementRows: StatementSettlementRow[] = applied
    .slice()
    .sort((a, b) =>
      ymd(a.date || a.settledAt).localeCompare(ymd(b.date || b.settledAt))
    )
    .map((s) => ({
      id: s.id,
      date: ymd(s.date || s.settledAt),
      from: s.from,
      to: s.to,
      fromName: labelOf(s.from),
      toName: labelOf(s.to),
      amount: s.amount,
      note: s.note ?? "",
    }));

  const dates = [
    ...sortedActive.map((e) => ymd(e.date || e.createdAt)),
    ...settlementRows.map((s) => s.date),
  ]
    .filter(Boolean)
    .sort();

  const largest = spendRows.reduce<Expense | null>(
    (best, e) => (!best || e.amount > best.amount ? e : best),
    null
  );

  const outstandingPaise = transfers.reduce((sum, t) => sum + toPaise(t.amount), 0);
  const memberCount = group.memberIds.length;
  const spent = computeMemberSpend(groupExpenses);
  const yourSpend = members.some((m) => m.isYou)
    ? {
        share: fromPaise(spent.share[currentUserId] ?? 0),
        paid: fromPaise(spent.paid[currentUserId] ?? 0),
      }
    : null;
  const hasKitty = Boolean(group.kittyEnabled) || active.some((e) => e.kind === "kitty_topup");

  return {
    group: {
      id: group.id,
      name: group.name,
      isDirect: Boolean(group.isDirect),
      archived: Boolean(group.archivedAt),
      memberCount,
    },
    generatedAt: now,
    periodStart: dates[0] ?? null,
    periodEnd: dates[dates.length - 1] ?? null,
    simplified: simplify,
    totals: {
      spend: fromPaise(spendPaise),
      expenseCount: spendRows.length,
      perHead: memberCount > 0 ? fromPaise(Math.round(spendPaise / memberCount)) : 0,
      settled: fromPaise(applied.reduce((sum, s) => sum + toPaise(s.amount), 0)),
      settlementCount: applied.length,
      outstanding: fromPaise(outstandingPaise),
      largestExpense: largest
        ? { title: largest.title, amount: largest.amount, date: ymd(largest.date || largest.createdAt) }
        : null,
    },
    you: members.find((m) => m.isYou) ?? null,
    yourSpend,
    members,
    transfers,
    categories,
    months,
    settlements: settlementRows,
    pending: {
      count: pendingRows.length,
      amount: fromPaise(pendingRows.reduce((sum, e) => sum + toPaise(e.amount), 0)),
    },
    kittyBalance: hasKitty ? computeKittyPoolBalance(active) : null,
    allSettled: transfers.length === 0,
  };
}
