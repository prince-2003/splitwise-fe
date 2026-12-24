import { inferCategory } from "@/domain/categories";
import { shareOf } from "@/domain/ledger/balances";
import { buildEvenPctMap } from "@/domain/ledger/splits";
import { isTokenForUser } from "@/store";
import type {
  Expense,
  ExpenseCategory,
  ExpenseKind,
  ExpenseSource,
  Group,
  GroupTokens,
  SplitMethod,
  TemplateCadence,
} from "@/domain/types";
import { allToOne, buildEvenShareMap } from "@/features/expenses/form/splitMaps";
import type {
  ExpenseDraft,
  ExpenseFormPrefill,
} from "@/features/expenses/form/types";

export interface SplitState {
  splitMethod: SplitMethod;
  included: Record<string, boolean>;
  exactValues: Record<string, string>;
  exactTyped: string[];
  pctValues: Record<string, string>;
  pctTyped: string[];
  /** Percentages were set by hand or by a prefill, so keep them across tabs. */
  pctCustomized: boolean;
  shareValues: Record<string, string>;
  shareCustomized: boolean;
}

export interface InitialValues extends SplitState {
  groupId: string;
  title: string;
  amountStr: string;
  paidBy: string;
  category: ExpenseCategory;
  categoryChosen: boolean;
  expenseDate: string;
  notes: string;
  kind: ExpenseKind;
  source: ExpenseSource;
  /** Absent means "leave as it is". */
  repeatMonthly?: boolean;
  cadence?: TemplateCadence;
}

export interface InitialContext {
  draft: ExpenseDraft | null;
  editingExpense: Expense | null;
  prefill: ExpenseFormPrefill | null;
  activeGroupId: string | null;
  groups: Group[];
  writableGroups: Group[];
  tokens: Record<string, GroupTokens>;
  currentUserId: string;
  todayYmd: string;
}

/** The group a fresh form points at: the preferred ones if writable, else any. */
function pickGroup(ctx: InitialContext, ...preferred: (string | null | undefined)[]) {
  const { groups, tokens, currentUserId, writableGroups } = ctx;
  const usable = preferred.find(
    (id) =>
      id &&
      isTokenForUser(tokens[id], currentUserId, true) &&
      !groups.find((g) => g.id === id)?.archivedAt
  );
  return usable || writableGroups[0]?.id || groups[0]?.id || "";
}

const membersOf = (groups: Group[], groupId: string) =>
  groups.find((g) => g.id === groupId)?.memberIds ?? [];

const everyone = (memberIds: string[]) =>
  Object.fromEntries(memberIds.map((id) => [id, true]));

/** An untouched equal split between the given members. */
function evenSplit(memberIds: string[]): SplitState {
  return {
    splitMethod: "equal",
    included: everyone(memberIds),
    exactValues: {},
    exactTyped: [],
    pctValues: buildEvenPctMap(memberIds),
    pctTyped: [],
    pctCustomized: false,
    shareValues: buildEvenShareMap(memberIds),
    shareCustomized: false,
  };
}

const filled = (values: Record<string, string>) =>
  Object.keys(values).filter((id) => values[id] !== "");

function fromDraft(draft: ExpenseDraft, ctx: InitialContext): InitialValues {
  const { editingExpense, groups, currentUserId, todayYmd } = ctx;
  const fallbackGroupId = editingExpense
    ? editingExpense.groupId
    : pickGroup(ctx, ctx.activeGroupId);
  const pctCustomized =
    draft.splitMethod === "percentage" &&
    Object.values(draft.pctValues ?? {}).some((v) => v !== "");

  return {
    groupId: groups.some((g) => g.id === draft.groupId) ? draft.groupId : fallbackGroupId,
    title: draft.title,
    amountStr: draft.amountStr,
    paidBy: draft.paidBy || (editingExpense ? editingExpense.paidBy : currentUserId),
    categoryChosen: Boolean(draft.categoryManuallyChosen ?? (draft.mode === "edit")),
    category: draft.category ?? inferCategory(draft.title),
    expenseDate: draft.expenseDate || todayYmd,
    notes: (draft.notes ?? "").slice(0, 500),
    kind: draft.kind ?? "standard",
    source: draft.source ?? "personal",
    splitMethod: draft.splitMethod,
    included: draft.included ?? {},
    exactValues: draft.exactValues ?? {},
    // Drafts saved before `exactTyped` existed: keep every amount they hold.
    exactTyped:
      draft.exactTyped ??
      (draft.mode === "edit" || draft.splitMethod === "exact"
        ? filled(draft.exactValues ?? {})
        : []),
    pctValues: draft.pctValues ?? {},
    pctTyped: draft.pctTyped ?? (pctCustomized ? filled(draft.pctValues ?? {}) : []),
    pctCustomized,
    shareValues: draft.shareValues ?? {},
    shareCustomized:
      draft.splitMethod === "shares" &&
      Object.values(draft.shareValues ?? {}).some((v) => v !== ""),
  };
}

function fromExpense(expense: Expense, ctx: InitialContext): InitialValues {
  const included: Record<string, boolean> = {};
  const exactValues: Record<string, string> = {};
  const activeIds: string[] = [];
  const memberIds = membersOf(ctx.groups, expense.groupId);
  for (const id of memberIds) {
    const share = shareOf(expense.splits, id);
    included[id] = share !== undefined;
    if (share !== undefined) activeIds.push(id);
    exactValues[id] = String(share ?? "");
  }
  return {
    groupId: expense.groupId,
    title: expense.title,
    amountStr: String(expense.amount),
    paidBy: expense.paidBy,
    categoryChosen: true,
    category: expense.category ?? inferCategory(expense.title),
    expenseDate: (expense.date || expense.createdAt || ctx.todayYmd).slice(0, 10),
    notes: (expense.notes ?? "").slice(0, 500),
    kind: expense.kind ?? "standard",
    source: expense.source ?? "personal",
    repeatMonthly: false,
    ...evenSplit(activeIds),
    splitMethod: "exact",
    included,
    exactValues,
    exactTyped: activeIds,
    shareValues: buildEvenShareMap(memberIds),
  };
}

function prefillSplit(prefill: ExpenseFormPrefill, memberIds: string[]): SplitState {
  if (prefill.split100ToPersonId) {
    const { included, pct } = allToOne(memberIds, prefill.split100ToPersonId);
    return {
      ...evenSplit(memberIds),
      splitMethod: "percentage",
      included,
      pctValues: pct,
      pctTyped: Object.keys(pct),
      pctCustomized: true,
    };
  }
  if (!prefill.splits || prefill.splits.length === 0) return evenSplit(memberIds);

  const included: Record<string, boolean> = {};
  const exact: Record<string, string> = {};
  const pct: Record<string, string> = {};
  const shares: Record<string, string> = {};
  const activeIds: string[] = [];
  for (const id of memberIds) {
    const share = shareOf(prefill.splits, id);
    included[id] = share !== undefined;
    if (share !== undefined) activeIds.push(id);
    exact[id] = String(share ?? "");
    pct[id] = String(share ?? "0");
    shares[id] = String(share ?? "1");
  }
  const base = {
    ...evenSplit(activeIds),
    included,
    shareValues: buildEvenShareMap(memberIds),
  };
  switch (prefill.splitMethod ?? "exact") {
    case "percentage":
      return {
        ...base,
        splitMethod: "percentage",
        pctValues: pct,
        pctTyped: Object.keys(pct),
        pctCustomized: true,
      };
    case "shares":
      return { ...base, splitMethod: "shares", shareValues: shares, shareCustomized: true };
    case "equal":
      return { ...base, splitMethod: "equal" };
    default:
      return { ...base, splitMethod: "exact", exactValues: exact, exactTyped: activeIds };
  }
}

function fromPrefill(prefill: ExpenseFormPrefill, ctx: InitialContext): InitialValues {
  const groupId = pickGroup(ctx, prefill.groupId, ctx.activeGroupId);
  return {
    groupId,
    title: prefill.title ?? "",
    amountStr:
      prefill.amount !== undefined && prefill.amount > 0 ? String(prefill.amount) : "",
    paidBy: prefill.paidBy || ctx.currentUserId,
    categoryChosen: Boolean(prefill.category),
    category: prefill.category ?? (prefill.title ? inferCategory(prefill.title) : "other"),
    expenseDate: ctx.todayYmd,
    notes: (prefill.notes ?? "").slice(0, 500),
    kind: prefill.kind ?? "standard",
    source: prefill.source ?? "personal",
    repeatMonthly: false,
    cadence: "monthly",
    ...prefillSplit(prefill, membersOf(ctx.groups, groupId)),
  };
}

function blank(ctx: InitialContext): InitialValues {
  const groupId = pickGroup(ctx, ctx.activeGroupId);
  return {
    groupId,
    title: "",
    amountStr: "",
    paidBy: ctx.currentUserId,
    categoryChosen: false,
    category: "other",
    expenseDate: ctx.todayYmd,
    notes: "",
    kind: "standard",
    source: "personal",
    repeatMonthly: false,
    ...evenSplit(membersOf(ctx.groups, groupId)),
  };
}

/** What the form holds when it opens: a saved draft wins over everything else. */
export function initialValues(ctx: InitialContext): InitialValues {
  if (ctx.draft) return fromDraft(ctx.draft, ctx);
  if (ctx.editingExpense) return fromExpense(ctx.editingExpense, ctx);
  if (ctx.prefill) return fromPrefill(ctx.prefill, ctx);
  return blank(ctx);
}
