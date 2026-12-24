import { api, unwrapPaginated, type PaginatedResponse, type RawExpense, type RawSettlementHistoryItem } from "@/core/apiClient";
import { inferCategory } from "@/core/categories";
import { generateNonce } from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { useAppStore } from "@/core/store";
import type { Expense, Group, Person, Settlement } from "@/core/types";
import { buildGroupStatement } from "@/core/statement/statementModel";

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? "" : String(value);
  // Prefix formula-leading cells (spreadsheet CSV injection defense)
  const neutralized =
    typeof value !== "number" &&
    // Plain signed amounts ("-12.50") are data, not formulas.
    !/^-?\d+(\.\d+)?$/.test(str) &&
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
export async function ensureFullGroupLedgerLoaded(groupId: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.onLine) return false;
  const st = useAppStore.getState();
  const personId = st.tokens[groupId]?.personId || st.currentUser?.id;
  if (!personId || !st.tokens[groupId]?.keyRegistered) return false;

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

  // Complete only if neither cache still has pages (e.g. the 50-page cap was hit).
  const more = (raw: unknown) => unwrapPaginated(raw as RawExpense[] | PaginatedResponse<RawExpense>).hasMore;
  return (
    !more(queryClient.getQueryData(queryKeys.groupExpenses(groupId))) &&
    !more(queryClient.getQueryData(queryKeys.groupSettlementsHistory(groupId)))
  );
}

export interface BuildGroupCsvOptions {
  group: Group;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  currentUserId?: string;
  simplify?: boolean;
}

const money = (n: number) => n.toFixed(2);

/**
 * Builds a UTF-8 BOM CSV ledger for a single group, spreadsheet-ready: one row
 * per expense or confirmed payment, in date order, with a column per member
 * holding how that row moved their balance (paid minus share). Each member
 * column sums to the "Balance" row at the bottom, which matches the app.
 */
export function buildGroupCsvContent({
  group,
  people,
  expenses,
  settlements,
  currentUserId = "",
  simplify = true,
}: BuildGroupCsvOptions): string {
  const st = buildGroupStatement({
    group,
    people,
    expenses,
    settlements,
    currentUserId,
    simplify,
  });
  const cols = st.members;

  const header = [
    "Date",
    "Type",
    "Description",
    "Category",
    "Paid by / From",
    "Amount (INR)",
    ...cols.map((m) => m.name),
    "Notes",
  ];

  type Row = { date: string; order: number; cells: string[] };
  const rows: Row[] = [];
  let order = 0;

  for (const month of st.months) {
    for (const r of month.rows) {
      rows.push({
        date: r.date,
        order: order++,
        cells: [
          r.date,
          r.kind === "expense" ? "Expense" : r.categoryLabel,
          r.title,
          r.categoryLabel,
          r.paidByName,
          money(r.amount),
          ...cols.map((m) => money(r.netByMember[m.id] ?? 0)),
          r.notes,
        ],
      });
    }
  }

  for (const s of st.settlements) {
    rows.push({
      date: s.date,
      order: order++,
      cells: [
        s.date,
        "Settlement",
        "Settlement payment",
        "Settlement",
        s.fromName,
        money(s.amount),
        ...cols.map((m) =>
          money(m.id === s.from ? s.amount : m.id === s.to ? -s.amount : 0)
        ),
        [`Paid to ${s.toName}`, s.note].filter(Boolean).join(" - "),
      ],
    });
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

  const footer: string[][] = [
    [],
    [
      "",
      "Balance",
      "Net position (+ is owed, - owes)",
      "",
      "",
      money(st.totals.spend),
      ...cols.map((m) => money(m.net)),
      "",
    ],
  ];
  for (const t of st.transfers) {
    footer.push([
      "",
      "To settle",
      `${t.fromName} pays ${t.toName}`,
      "",
      t.fromName,
      money(t.amount),
      ...cols.map(() => ""),
      t.toUpiId ? `UPI: ${t.toUpiId}` : "",
    ]);
  }

  const lines = [header, ...rows.map((r) => r.cells), ...footer].map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(",")
  );
  return `\uFEFF${lines.join("\r\n")}`;
}

export interface LoadFullLedgerOptions {
  group: Group;
  expenses: Expense[];
  settlements: Settlement[];
  hasMoreExpenses?: boolean;
  hasMoreSettlements?: boolean;
}

/**
 * Best-effort: pulls every remaining page of expenses and settlements when
 * online and merges the raw cache over the loaded items. On failure or when
 * offline it falls back to whatever is already loaded.
 */
export async function loadFullGroupLedger({
  group,
  expenses,
  settlements,
  hasMoreExpenses = false,
  hasMoreSettlements = false,
}: LoadFullLedgerOptions): Promise<{
  expenses: Expense[];
  settlements: Settlement[];
  /** False when older pages were needed but could not all be loaded. */
  complete: boolean;
}> {
  let finalExpenses = expenses;
  let finalSettlements = settlements;
  let complete = !(hasMoreExpenses || hasMoreSettlements);

  if (
    (hasMoreExpenses || hasMoreSettlements) &&
    typeof navigator !== "undefined" &&
    navigator.onLine
  ) {
    try {
      complete = await ensureFullGroupLedgerLoaded(group.id);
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
            kind: e.kind,
            source: e.source,
            status: e.status,
            pendingPayerIds: e.pendingPayerIds,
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
      complete = false; // fall back to cached items, flagged as partial
    }
  }

  return { expenses: finalExpenses, settlements: finalSettlements, complete };
}

export interface ExportGroupCsvOptions extends BuildGroupCsvOptions {
  hasMoreExpenses?: boolean;
  hasMoreSettlements?: boolean;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke after a tick so the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const PARTIAL_WARNING = "Partial ledger - some entries could not be loaded";

/**
 * Downloads the full group ledger as a UTF-8 BOM CSV file. Resolves to false
 * when the ledger was partial (the file then starts with a warning line).
 */
export async function exportGroupCsv({
  group,
  people,
  expenses,
  settlements,
  currentUserId,
  simplify,
  hasMoreExpenses = false,
  hasMoreSettlements = false,
}: ExportGroupCsvOptions): Promise<boolean> {
  const full = await loadFullGroupLedger({
    group,
    expenses,
    settlements,
    hasMoreExpenses,
    hasMoreSettlements,
  });

  const csv = buildGroupCsvContent({
    group,
    people,
    expenses: full.expenses,
    settlements: full.settlements,
    currentUserId,
    simplify,
  });
  const body = full.complete ? csv : `${csv.slice(0, 1)}${PARTIAL_WARNING}\r\n${csv.slice(1)}`; // slice(0,1) is the BOM

  triggerDownload(
    new Blob([body], { type: "text/csv;charset=utf-8;" }),
    `splitr-${slugifyGroupName(group.name)}-${formatLocalYmd()}.csv`
  );
  return full.complete;
}

export type StatementDelivery = "shared" | "downloaded" | "cancelled";

export type ExportGroupStatementPdfOptions = ExportGroupCsvOptions;

function prefersShareSheet(file: File): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") {
    return false;
  }
  const coarse =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  if (!coarse) return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Loads the full ledger, builds the statement and renders the PDF (in a Web
 * Worker, so the UI stays responsive) into a File ready to share or download.
 */
export async function prepareGroupStatementPdf({
  group,
  people,
  expenses,
  settlements,
  currentUserId,
  simplify,
  hasMoreExpenses = false,
  hasMoreSettlements = false,
}: ExportGroupStatementPdfOptions): Promise<File> {
  const full = await loadFullGroupLedger({
    group,
    expenses,
    settlements,
    hasMoreExpenses,
    hasMoreSettlements,
  });
  // Statement totals would be wrong, so refuse rather than render a partial PDF.
  if (!full.complete) {
    throw new Error("Couldn't load the full ledger. Go online and try again.");
  }

  const statement = buildGroupStatement({
    group,
    people,
    expenses: full.expenses,
    settlements: full.settlements,
    currentUserId,
    simplify,
  });

  const { renderStatementInWorker } = await import("@/core/statement/pdfClient");
  const bytes = await renderStatementInWorker(statement);

  const filename = `splitr-${slugifyGroupName(group.name)}-statement-${formatLocalYmd()}.pdf`;
  return new File([bytes as BlobPart], filename, { type: "application/pdf" });
}

/**
 * Hands a prepared statement to the user: via the native share sheet on touch
 * devices that support file sharing, otherwise as a download.
 */
export async function deliverStatementFile(
  file: File,
  group: Pick<Group, "name">
): Promise<StatementDelivery> {
  if (prefersShareSheet(file)) {
    try {
      await navigator.share({
        files: [file],
        title: `${group.name} statement`,
        text: `${group.name} statement from Splitr`,
      });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Any other share failure: fall through to a plain download.
    }
  }

  triggerDownload(file, file.name);
  return "downloaded";
}

/** Prepare + deliver in one step. */
export async function exportGroupStatementPdf(
  options: ExportGroupStatementPdfOptions
): Promise<StatementDelivery> {
  const file = await prepareGroupStatementPdf(options);
  return deliverStatementFile(file, options.group);
}
