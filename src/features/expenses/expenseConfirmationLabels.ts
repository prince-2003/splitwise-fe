import { expenseStatusOf } from "@/domain/ledger/balances";
import type { Expense, Person } from "@/domain/types";

function firstName(
  id: string | undefined,
  people: Person[],
  currentUserId: string,
  fallback?: string
): string {
  if (id && id === currentUserId) return "you";
  const name = people.find((p) => p.id === id)?.name || fallback || "Member";
  return name.split(" ")[0];
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "the payer";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Named payers who still have to confirm (falls back to the payer for optimistic rows). */
export function pendingPayerIdsOf(expense: Expense): string[] {
  if (expenseStatusOf(expense) !== "pending") return [];
  const ids = expense.pendingPayerIds ?? [];
  return ids.length > 0 ? ids : expense.paidBy ? [expense.paidBy] : [];
}

export function isAwaitingMyConfirmation(expense: Expense, currentUserId: string): boolean {
  return Boolean(currentUserId) && pendingPayerIdsOf(expense).includes(currentUserId);
}

export function pendingStatusLabel(
  expense: Expense,
  people: Person[],
  currentUserId: string
): string {
  const names = pendingPayerIdsOf(expense).map((id) => firstName(id, people, currentUserId));
  return `Pending: waiting for ${joinNames(names)} to confirm`;
}

export function rejectedStatusLabel(
  expense: Expense,
  people: Person[],
  currentUserId: string
): string {
  const who = firstName(expense.rejectedBy, people, currentUserId, expense.rejectedByName);
  return `Rejected by ${who === "you" ? "you" : who}`;
}
