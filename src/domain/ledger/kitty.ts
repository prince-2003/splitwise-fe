import type { Expense, Group, Settlement } from "@/domain/types";
import { formatINR } from "@/domain/ledger/format";
import { toPaise, isActiveExpense, computeGroupBalances } from "@/domain/ledger/balances";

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

/** How much of everything put into the pool is still there, 0 to 100. */
export function kittyFillPct(expenses: Expense[]): number {
  let inPaise = 0;
  for (const exp of expenses) {
    if (isActiveExpense(exp) && exp.kind === "kitty_topup") inPaise += toPaise(exp.amount);
  }
  if (inPaise === 0) return 0;
  return Math.min(100, Math.max(0, Math.round((computeKittyRemainingPaise(expenses) / inPaise) * 100)));
}

export interface KittySetAside {
  setAsidePaise: number;
  holderId: string;
  stakes: { personId: string; paise: number }[];
}

/**
 * Settle-up must not make the holder pay out money still in the kitty: the pool is set aside,
 * credited to the holder and debited from contributors pro rata to their net contributions.
 * Mirrors the server's settlements endpoint exactly (same floor + largest-remainder rounding).
 */
export function applyKittySetAside(
  balancesPaise: Record<string, number>,
  group: Pick<Group, "memberIds" | "kittyEnabled" | "kittyHolder">,
  expenses: Expense[]
): { adjusted: Record<string, number>; setAsidePaise: number; stakes: { personId: string; paise: number }[] } {
  const none = { adjusted: balancesPaise, setAsidePaise: 0, stakes: [] };
  const holder = group.kittyHolder || "";
  if (!group.kittyEnabled || !holder) return none;
  const setAside = Math.max(computeKittyRemainingPaise(expenses), 0);
  if (setAside === 0) return none;

  const contrib: Record<string, number> = {};
  for (const exp of expenses) {
    if (!isActiveExpense(exp)) continue;
    if (exp.kind === "kitty_topup") {
      contrib[exp.paidBy] = (contrib[exp.paidBy] ?? 0) + toPaise(exp.amount);
    } else if (exp.kind === "kitty_refund") {
      for (const s of exp.splits) contrib[s.personId] = (contrib[s.personId] ?? 0) - toPaise(s.share);
    }
  }
  // The holder counts as a contributor too: their own top-ups are their stake.
  const rows = group.memberIds
    .map((id) => ({ id, c: Math.max(contrib[id] ?? 0, 0) }))
    .filter((r) => r.c > 0);
  const total = rows.reduce((sum, r) => sum + r.c, 0);
  if (total === 0) return none;

  const alloc = rows.map((r) => ({
    id: r.id,
    paise: Math.floor((setAside * r.c) / total),
    rem: (setAside * r.c) % total,
  }));
  let left = setAside - alloc.reduce((sum, a) => sum + a.paise, 0);
  const byRemainder = [...alloc].sort((a, b) => b.rem - a.rem || (a.id < b.id ? -1 : 1));
  for (const a of byRemainder) {
    if (left <= 0) break;
    a.paise += 1;
    left -= 1;
  }

  const adjusted = { ...balancesPaise, [holder]: (balancesPaise[holder] ?? 0) + setAside };
  for (const a of alloc) adjusted[a.id] = (adjusted[a.id] ?? 0) - a.paise;
  return {
    adjusted,
    setAsidePaise: setAside,
    stakes: alloc.filter((a) => a.paise > 0).map((a) => ({ personId: a.id, paise: a.paise })),
  };
}

/** One muted line about the user's part in the set-aside kitty, or null. */
export function kittyNoteFor(kitty: KittySetAside | undefined, userId: string): string | null {
  if (!kitty || kitty.setAsidePaise <= 0 || !userId) return null;
  if (kitty.holderId === userId) return `You're holding ${formatINR(kitty.setAsidePaise / 100)} of kitty money`;
  const mine = kitty.stakes.find((s) => s.personId === userId)?.paise;
  return mine ? `${formatINR(mine / 100)} of yours is in the kitty` : null;
}

/** computeGroupBalances (rupees) with the kitty set aside, plus the kitty breakdown. */
export function computeGroupBalancesWithKitty(
  group: Pick<Group, "memberIds" | "kittyEnabled" | "kittyHolder">,
  expenses: Expense[],
  settlements: Settlement[]
): { balances: Record<string, number>; kitty: KittySetAside } {
  const raw = computeGroupBalances(group.memberIds, expenses, settlements);
  const paise: Record<string, number> = {};
  for (const [id, v] of Object.entries(raw)) paise[id] = toPaise(v);
  const { adjusted, setAsidePaise, stakes } = applyKittySetAside(paise, group, expenses);
  if (setAsidePaise === 0) return { balances: raw, kitty: { setAsidePaise: 0, holderId: "", stakes: [] } };
  const balances: Record<string, number> = {};
  for (const [id, v] of Object.entries(adjusted)) balances[id] = v === 0 ? 0 : v / 100;
  return { balances, kitty: { setAsidePaise, holderId: group.kittyHolder || "", stakes } };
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
      return "You can only top up the kitty with your own money. You must be the payer.";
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
