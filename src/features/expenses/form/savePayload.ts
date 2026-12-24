import { shareOf } from "@/domain/ledger/balances";
import { kittyExpenseError } from "@/domain/ledger/kitty";
import { type SplitPreviewResult } from "@/domain/ledger/splits";
import type {
  Expense,
  ExpenseCategory,
  ExpenseKind,
  ExpenseSource,
  Group,
  SplitMethod,
  TemplateCadence,
} from "@/domain/types";
import type {
  ExpenseFormPrefill,
  ExpenseFormSavePayload,
} from "@/features/expenses/form/types";

export interface ExpenseFormValues {
  groupId: string;
  selectedGroup: Group | undefined;
  title: string;
  amountNum: number;
  paidBy: string;
  category: ExpenseCategory;
  expenseDate: string;
  todayYmd: string;
  notes: string;
  kind: ExpenseKind;
  source: ExpenseSource;
  repeatMonthly: boolean;
  cadence: TemplateCadence;
  splitMethod: SplitMethod;
  splitPreview: SplitPreviewResult;
  activeMemberIds: string[];
  pctValues: Record<string, string>;
  shareValues: Record<string, string>;
  currentUserId: string;
  kittyHolderId: string;
  editingExpense: Expense | null;
  prefill: ExpenseFormPrefill | null;
}

/** The first thing wrong with the form, or null when it can be saved. */
export function validateExpenseForm(v: ExpenseFormValues): string | null {
  if (!v.groupId) return "Please select a group.";
  if (!v.title.trim()) return "Please enter a description.";
  if (v.amountNum <= 0) return "Amount must be greater than ₹0.";
  if (!v.splitPreview.isValid) {
    return `Fix split allocation: ${v.splitPreview.statusLabel}`;
  }
  if (v.notes.length > 500) return "Notes must be 500 characters or fewer.";
  if (!v.selectedGroup?.kittyEnabled) return null;
  return kittyExpenseError({
    kind: v.kind,
    source: v.source,
    paidBy: v.paidBy,
    requesterId: v.currentUserId,
    kittyEnabled: v.selectedGroup.kittyEnabled,
    kittyHolderId: v.kittyHolderId,
    splits: v.splitPreview.splits,
    amount: v.amountNum,
  });
}

export function buildSavePayload(v: ExpenseFormValues): ExpenseFormSavePayload {
  const effectiveDate = v.expenseDate || v.todayYmd;
  const dayOfMonth = Math.min(
    28,
    Math.max(1, parseInt(effectiveDate.slice(8, 10), 10) || 1)
  );
  // A repeating template stores what was typed (percent or shares), not rupees.
  const typedSplits = (values: Record<string, string>, blank: string) =>
    v.activeMemberIds.map((id) => ({
      personId: id,
      share: parseFloat(values[id] || blank) || 0,
    }));
  const templateSplits =
    v.splitMethod === "percentage"
      ? typedSplits(v.pctValues, "0")
      : v.splitMethod === "shares"
        ? typedSplits(v.shareValues, "1")
        : v.splitPreview.splits;

  return {
    groupId: v.groupId,
    title: v.title.trim(),
    amount: Math.round(v.amountNum * 100) / 100,
    paidBy: v.paidBy,
    category: v.category,
    expenseDate: effectiveDate,
    notes: v.notes.trim() || undefined,
    ...(v.selectedGroup?.kittyEnabled ? { kind: v.kind, source: v.source } : {}),
    ...(!v.editingExpense && v.repeatMonthly
      ? {
          repeatMonthly: true,
          cadence: v.cadence,
          dayOfMonth,
          splitMethod: v.splitMethod,
          templateSplits,
        }
      : {}),
    ...(v.prefill?.templateIdToAdvance
      ? { templateIdToAdvance: v.prefill.templateIdToAdvance }
      : {}),
    splits: v.splitPreview.splits,
    ...(v.editingExpense ? { editingExpenseId: v.editingExpense.id } : {}),
  };
}

/** Has the user entered anything that closing would throw away? */
export function isFormDirty(
  form: {
    title: string;
    amountStr: string;
    notes: string;
    paidBy: string;
    splitMethod: SplitMethod;
    included: Record<string, boolean>;
    exactValues: Record<string, string>;
  },
  original: Expense | null
): boolean {
  const { title, amountStr, notes, paidBy, splitMethod, included, exactValues } = form;
  if (!original) {
    return title.trim() !== "" || amountStr.trim() !== "" || notes.trim() !== "";
  }
  return (
    title.trim() !== original.title.trim() ||
    Math.abs((parseFloat(amountStr) || 0) - original.amount) > 0.001 ||
    notes.trim() !== (original.notes ?? "").trim() ||
    paidBy !== original.paidBy ||
    splitMethod !== "exact" ||
    original.splits.some(
      ({ personId }) =>
        !included[personId] ||
        Math.abs(
          (parseFloat(exactValues[personId] ?? "") || 0) - (shareOf(original.splits, personId) ?? 0)
        ) > 0.001
    )
  );
}
