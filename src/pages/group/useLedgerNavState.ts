import { useEffect, useState } from "react";
import type { Expense, Group } from "@/domain/types";

export type LedgerMobileTab = "expenses" | "balances";

/**
 * Mobile tab + expanded expense row state, reset on group change, plus the
 * deep-link effect that expands and scrolls to a focused expense.
 */
export function useLedgerNavState(
  activeGroupId: string | null,
  activeGroup: Group | null,
  groupExpenses: Expense[],
  focusedExpenseId: string | null,
  onClearFocusedExpense?: () => void
) {
  const [mobileTab, setMobileTab] = useState<LedgerMobileTab>("expenses");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setMobileTab("expenses");
    setExpandedId(null);
  }, [activeGroupId]);

  useEffect(() => {
    if (!focusedExpenseId || !activeGroup) return;
    if (!groupExpenses.some((e) => e.id === focusedExpenseId)) return;

    setMobileTab("expenses");
    setExpandedId(focusedExpenseId);

    const raf = window.requestAnimationFrame(() => {
      const escapedId = focusedExpenseId.replace(/"/g, '\\"');
      const el = document.querySelector(`[data-expense-id="${escapedId}"]`);
      if (el && typeof el.scrollIntoView === "function") {
        const reduceMotion =
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        el.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "center",
        });
      }
      onClearFocusedExpense?.();
    });

    return () => window.cancelAnimationFrame(raf);
  }, [focusedExpenseId, activeGroup, groupExpenses, onClearFocusedExpense]);

  return { mobileTab, setMobileTab, expandedId, setExpandedId };
}
