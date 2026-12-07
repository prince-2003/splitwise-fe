import { api, unwrapPaginated, type PaginatedResponse, type RawExpense, type RawSettlementHistoryItem } from "@/core/apiClient";
import { CATEGORY_META, inferCategory } from "@/core/categories";
import { generateNonce } from "@/core/deviceAuth";
import { formatINR, isAppliedSettlement } from "@/core/ledger";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { useAppStore } from "@/core/store";
import type { Expense, Group, Person, Settlement } from "@/core/types";

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? "" : String(value);
  // Prefix formula-leading cells (spreadsheet CSV injection defense)
  const neutralized =
    typeof value !== "number" &&
    (/^[\t\r ]*[=+\-@]/.test(str) || /^[\t\r]/.test(str))
      ? `'${str}`
      : str;
  // Also quote on ";" and tab: semicolon-separator locales (common Excel
  // setups) would otherwise split "x;=1+1" into a second, formula cell.
  if (/[",;\t\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function slugifyGroupName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "group";
}

function formatLocalYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Fetches any unloaded pagination pages for a group's expenses and settlements
 * when online, updating the React Query cache so offline/cached fallback works seamlessly.
 */
export async function ensureFullGroupLedgerLoaded(groupId: string): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.onLine) return;
  const st = useAppStore.getState();
  const personId = st.tokens[groupId]?.personId || st.currentUser?.id;
  if (!personId || !st.tokens[groupId]?.keyRegistered) return;

  // Fetch remaining expense pages (capped at 50 extra pages for safety)
  for (let page = 0; page < 50; page++) {
    const rawExp = queryClient.getQueryData<
      RawExpense[] | PaginatedResponse<RawExpense>
    >(queryKeys.groupExpenses(groupId));
    const currentExp = unwrapPaginated(rawExp);
    if (!currentExp.hasMore || !currentExp.nextCursor) break;
    const older = await api.getGroupExpenses(
      groupId,
      personId,
      generateNonce(),
      { limit: 50, before: currentExp.nextCursor }
    );
    const seen = new Set(currentExp.items.map((e) => e._id));
    const merged = [
      ...currentExp.items,
      ...older.items.filter((e) => !seen.has(e._id)),
    ];
    queryClient.setQueryData<PaginatedResponse<RawExpense>>(
      queryKeys.groupExpenses(groupId),
      { items: merged, nextCursor: older.nextCursor, hasMore: older.hasMore }
    );
    if (!older.hasMore || !older.nextCursor) break;
  }

  // Fetch remaining settlement pages
  for (let page = 0; page < 50; page++) {
    const rawStl = queryClient.getQueryData<
      RawSettlementHistoryItem[] | PaginatedResponse<RawSettlementHistoryItem>
    >(queryKeys.groupSettlementsHistory(groupId));
    const currentStl = unwrapPaginated(rawStl);
    if (!currentStl.hasMore || !currentStl.nextCursor) break;
    const older = await api.getSettlementHistory(
      groupId,
      personId,
      generateNonce(),
      { limit: 50, before: currentStl.nextCursor }
    );
    const seen = new Set(currentStl.items.map((s) => s._id));
    const merged = [
      ...currentStl.items,
      ...older.items.filter((s) => !seen.has(s._id)),
    ];
    queryClient.setQueryData<PaginatedResponse<RawSettlementHistoryItem>>(
      queryKeys.groupSettlementsHistory(groupId),
      { items: merged, nextCursor: older.nextCursor, hasMore: older.hasMore }
    );
    if (!older.hasMore || !older.nextCursor) break;
  }
}

export interface BuildGroupCsvOptions {
  group: Group;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  currentUserId?: string;
}

/** Builds a UTF-8 BOM CSV ledger statement string for a single group. */
export function buildGroupCsvContent({
  group,
  people,
  expenses,
  settlements,
  currentUserId = "",
}: BuildGroupCsvOptions): string {
  const personName = (id: string) => {
    if (currentUserId && id === currentUserId) {
      const me = people.find((p) => p.id === id);
      return me ? `${me.name} (You)` : "You";
    }
    return people.find((p) => p.id === id)?.name || "Member";
  };

  const header = [
    "Type",
    "Date",
    "Description",
    "Category",
    "Paid By / From",
    "Split / To",
    "Amount (INR)",
    "Notes",
  ];

  const rows: string[][] = [];

  const groupExpenses = expenses
    .filter((e) => e.groupId === group.id)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  for (const e of groupExpenses) {
    const cat = e.category || inferCategory(e.title);
    const catLabel = CATEGORY_META[cat]?.label ?? cat;
    const splitSummary = e.splits
      .map((s) => `${personName(s.personId)}: ${formatINR(s.share)}`)
      .join(" | ");
    rows.push([
      "Expense",
      (e.date || e.createdAt || "").slice(0, 10),
      e.title,
      catLabel,
      personName(e.paidBy),
      splitSummary,
      e.amount.toFixed(2),
      e.notes ?? "",
    ]);
  }

  const groupSettlements = settlements
    .filter((s) => s.groupId === group.id)
    .slice()
    .sort((a, b) => {
      const ka = a.settledAt || a.date;
      const kb = b.settledAt || b.date;
      return ka < kb ? 1 : ka > kb ? -1 : 0;
    });

  for (const s of groupSettlements) {
    // Only confirmed settlements are part of the ledger (pending/rejected/voided never moved money).
    if (!isAppliedSettlement(s)) continue;
    rows.push([
      "Settlement",
      (s.date || s.settledAt || "").slice(0, 10),
      "Settlement payment",
      "Settlement",
      personName(s.from),
      personName(s.to),
      s.amount.toFixed(2),
      s.note ?? "",
    ]);
  }

  const lines = [header, ...rows].map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(",")
  );
  return `\uFEFF${lines.join("\r\n")}`;
}

export interface ExportGroupCsvOptions extends BuildGroupCsvOptions {
  hasMoreExpenses?: boolean;
  hasMoreSettlements?: boolean;
}

/** Downloads the full group ledger as a UTF-8 BOM CSV file. */
export async function exportGroupCsv({
  group,
  people,
  expenses,
  settlements,
  currentUserId,
  hasMoreExpenses = false,
  hasMoreSettlements = false,
}: ExportGroupCsvOptions): Promise<void> {
  let finalExpenses = expenses;
  let finalSettlements = settlements;

  if (
    (hasMoreExpenses || hasMoreSettlements) &&
    typeof navigator !== "undefined" &&
    navigator.onLine
  ) {
    try {
      await ensureFullGroupLedgerLoaded(group.id);
      const rawExp = unwrapPaginated(
        queryClient.getQueryData<RawExpense[] | PaginatedResponse<RawExpense>>(
          queryKeys.groupExpenses(group.id)
        )
      ).items;
      if (rawExp.length > 0) {
        const mappedIds = new Set<string>();
        const mergedExp: Expense[] = rawExp.map((e) => {
          mappedIds.add(e._id);
          return {
            id: e._id,
            groupId: group.id,
            title: e.description,
            amount: e.amount,
            paidBy: e.paid_by?._id ?? "",
            date: (e.expenseDate || e.createdAt || "").slice(0, 10),
            category: e.category || inferCategory(e.description),
            splitMethod: "exact",
            splits: e.split_details.map((s) => ({
              personId: s.id,
              name: s.name,
              share: s.share,
            })),
            notes: e.notes,
            createdAt: e.createdAt,
          };
        });
        for (const existing of expenses) {
          if (existing.groupId === group.id && !mappedIds.has(existing.id)) {
            mergedExp.push(existing);
          }
        }
        finalExpenses = mergedExp;
      }

      const rawStl = unwrapPaginated(
        queryClient.getQueryData<
          RawSettlementHistoryItem[] | PaginatedResponse<RawSettlementHistoryItem>
        >(queryKeys.groupSettlementsHistory(group.id))
      ).items;
      if (rawStl.length > 0) {
        const stlIds = new Set<string>();
        const mergedStl: Settlement[] = rawStl.map((st) => {
          stlIds.add(st._id);
          return {
            id: st._id,
            groupId: group.id,
            from: st.from?._id ?? "",
            to: st.to?._id ?? "",
            amount: st.amount,
            date: (st.settledAt || "").slice(0, 10),
            settledAt: st.settledAt,
            note: st.note,
            status: st.status ?? "confirmed",
          };
        });
        for (const existing of settlements) {
          if (existing.groupId === group.id && !stlIds.has(existing.id)) {
            mergedStl.push(existing);
          }
        }
        finalSettlements = mergedStl;
      }
    } catch {
      // Fall back cleanly to cached items
    }
  }

  const csv = buildGroupCsvContent({
    group,
    people,
    expenses: finalExpenses,
    settlements: finalSettlements,
    currentUserId,
  });

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `splitr-${slugifyGroupName(group.name)}-${formatLocalYmd()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Triggers print / Save as PDF after loading any remaining ledger pages when online. */
export async function printGroupLedger(
  groupId: string,
  hasMoreExpenses = false,
  hasMoreSettlements = false
): Promise<void> {
  if (
    (hasMoreExpenses || hasMoreSettlements) &&
    typeof navigator !== "undefined" &&
    navigator.onLine
  ) {
    try {
      await ensureFullGroupLedgerLoaded(groupId);
    } catch {
      // Fall back cleanly to cached ledger
    }
  }
  window.print();
}
