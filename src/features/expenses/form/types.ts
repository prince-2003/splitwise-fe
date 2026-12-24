import type { FormEvent } from "react";
import type { SplitPreviewResult } from "@/domain/ledger/splits";
import type {
  Expense,
  ExpenseCategory,
  ExpenseKind,
  ExpenseSource,
  Group,
  GroupTokens,
  Person,
  SplitMethod,
  TemplateCadence,
} from "@/domain/types";

/** Trip-kitty mode pills in the expense form. */
export type KittyMode = "personal" | "kitty_spend" | "kitty_topup" | "kitty_refund";

export interface ExpenseDraft {
  userId: string;
  mode: "new" | "edit";
  editingExpenseId: string | null;
  groupId: string;
  title: string;
  amountStr: string;
  paidBy: string;
  category?: ExpenseCategory;
  categoryManuallyChosen?: boolean;
  expenseDate?: string;
  notes?: string;
  kind?: ExpenseKind;
  source?: ExpenseSource;
  splitMethod: SplitMethod;
  included: Record<string, boolean>;
  exactValues: Record<string, string>;
  /** Members whose exact amount was typed; the others share what is left. */
  exactTyped?: string[];
  pctTyped?: string[];
  pctValues: Record<string, string>;
  shareValues: Record<string, string>;
  updatedAt: number;
}

export interface ExpenseFormPrefill {
  key?: string;
  groupId?: string;
  title?: string;
  amount?: number;
  paidBy?: string;
  category?: ExpenseCategory;
  notes?: string;
  splitMethod?: SplitMethod;
  splits?: { personId: string; share: number }[];
  split100ToPersonId?: string;
  kind?: ExpenseKind;
  source?: ExpenseSource;
  templateIdToAdvance?: string;
}

export interface ExpenseFormSavePayload {
  groupId: string;
  title: string;
  amount: number;
  paidBy: string;
  category: ExpenseCategory;
  expenseDate: string;
  notes?: string;
  kind?: ExpenseKind;
  source?: ExpenseSource;
  repeatMonthly?: boolean;
  cadence?: TemplateCadence;
  dayOfMonth?: number;
  splitMethod?: SplitMethod;
  templateSplits?: { personId: string; share: number }[];
  templateIdToAdvance?: string;
  splits: { personId: string; share: number }[];
  editingExpenseId?: string;
}

export interface UseExpenseFormOptions {
  isOpen: boolean;
  editingExpense?: Expense | null;
  prefill?: ExpenseFormPrefill | null;
  activeGroupId: string | null;
  groups: Group[];
  people: Person[];
  currentUserId: string;
  tokens: Record<string, GroupTokens>;
  onSave: (payload: ExpenseFormSavePayload) => Promise<void>;
  onClose: () => void;
}

export interface UseExpenseFormResult {
  groupId: string;
  selectedGroup: Group | undefined;
  writableGroups: Group[];
  groupMembers: Person[];
  activeMembers: Person[];
  title: string;
  setTitle: (title: string) => void;
  amountStr: string;
  amountNum: number;
  handleAmountChange: (nextAmountStr: string) => void;
  paidBy: string;
  setPaidBy: (personId: string) => void;
  category: ExpenseCategory;
  setCategory: (category: ExpenseCategory) => void;
  expenseDate: string;
  setExpenseDate: (date: string) => void;
  todayYmd: string;
  notes: string;
  setNotes: (notes: string) => void;
  kind: ExpenseKind;
  setKind: (kind: ExpenseKind) => void;
  source: ExpenseSource;
  setSource: (source: ExpenseSource) => void;
  /** Explicit trip-kitty holder of the selected group ("" when none / kitty off). */
  kittyHolderId: string;
  isKittyHolder: boolean;
  /** Switches kitty mode and aligns payer/splits with the server's kitty rules. */
  selectKittyMode: (mode: KittyMode) => void;
  repeatMonthly: boolean;
  setRepeatMonthly: (repeat: boolean) => void;
  cadence: TemplateCadence;
  setCadence: (cadence: TemplateCadence) => void;
  splitMethod: SplitMethod;
  handleTabChange: (tabId: SplitMethod) => void;
  included: Record<string, boolean>;
  handleToggleMember: (memberId: string) => void;
  exactValues: Record<string, string>;
  pctValues: Record<string, string>;
  shareValues: Record<string, string>;
  handleExactChange: (memberId: string, value: string) => void;
  handleExactBlur: () => void;
  exactTyped: string[];
  handlePctChange: (memberId: string, value: string) => void;
  handlePctBlur: () => void;
  pctTyped: string[];
  handleShareChange: (memberId: string, value: string) => void;
  handleGroupChange: (newGroupId: string) => void;
  handleAutoFillEvenly: () => void;
  splitPreview: SplitPreviewResult;
  myShare: number;
  myNetImpact: number;
  error: string;
  setError: (error: string) => void;
  submitting: boolean;
  confirmDiscard: boolean;
  keepEditing: () => void;
  discardAndClose: () => void;
  handleSubmit: (e?: FormEvent) => Promise<void>;
  handleClose: () => void;
}
