import type { Expense, Settlement } from "@/domain/types";

export type ActivityFilter = "all" | "expenses" | "settlements";

export type ActivityItem =
  | { kind: "expense"; sortKey: string; dateKey: string; data: Expense }
  | { kind: "settlement"; sortKey: string; dateKey: string; data: Settlement };

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateGroupHeader(dateKey: string): string {
  const now = new Date();
  const todayKey = toLocalYmd(now);
  if (dateKey === todayKey) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dateKey === toLocalYmd(yesterday)) return "Yesterday";

  const parsed = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year:
      parsed.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

/** Expenses and settlements the viewer may see, newest first, grouped by day. */
export function buildActivityFeed(
  expenses: Expense[],
  settlements: Settlement[],
  accessibleGroupIds: Set<string>,
  filter: ActivityFilter
) {
  const items: ActivityItem[] = [];

  if (filter === "all" || filter === "expenses") {
    for (const e of expenses) {
      if (!accessibleGroupIds.has(e.groupId)) continue;
      const dateKey = (e.date || e.createdAt || "").slice(0, 10);
      items.push({
        kind: "expense",
        sortKey: e.createdAt || `${dateKey}T00:00:00.000Z`,
        dateKey,
        data: e,
      });
    }
  }

  if (filter === "all" || filter === "settlements") {
    for (const s of settlements) {
      if (!accessibleGroupIds.has(s.groupId)) continue;
      const dateKey = (s.date || s.settledAt || "").slice(0, 10);
      items.push({
        kind: "settlement",
        sortKey: s.settledAt || `${dateKey}T23:59:59.000Z`,
        dateKey,
        data: s,
      });
    }
  }

  items.sort((a, b) =>
    a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0
  );

  const buckets: { dateKey: string; label: string; items: ActivityItem[] }[] =
    [];
  const indexByDate = new Map<string, number>();

  for (const item of items) {
    const idx = indexByDate.get(item.dateKey);
    if (idx === undefined) {
      indexByDate.set(item.dateKey, buckets.length);
      buckets.push({
        dateKey: item.dateKey,
        label: formatDateGroupHeader(item.dateKey),
        items: [item],
      });
    } else {
      buckets[idx].items.push(item);
    }
  }

  return buckets;
}
