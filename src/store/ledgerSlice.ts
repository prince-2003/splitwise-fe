import type { StateCreator } from "zustand";
import type { AppStore, LedgerSlice } from "@/store/types";
import { createExpensesActions } from "@/store/ledger/expenses";
import { createExpenseReviewActions } from "@/store/ledger/expenseReview";
import { createSettlementsActions } from "@/store/ledger/settlements";
import { createTemplatesActions } from "@/store/ledger/templates";

export const createLedgerSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  LedgerSlice
> = (...args) => ({
  ...createExpensesActions(...args),
  ...createExpenseReviewActions(...args),
  ...createSettlementsActions(...args),
  ...createTemplatesActions(...args),
});
