import { useEffect, useMemo, useState } from "react";
import type { Expense, ExpenseCategory, Person } from "@/domain/types";

export interface LedgerFilters {
  search: string;
  setSearch: (value: string) => void;
  categoryFilter: ExpenseCategory | "all";
  setCategoryFilter: (value: ExpenseCategory | "all") => void;
  payerFilter: string;
  setPayerFilter: (value: string) => void;
}

/** Search/category/payer filter state and the filtered, date-sorted expenses. */
export function useLedgerFilters(
  activeGroupId: string | null,
  groupExpenses: Expense[],
  personById: (id: string) => Person | undefined
) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "all">(
    "all"
  );
  const [payerFilter, setPayerFilter] = useState<string>("all");

  useEffect(() => {
    setSearch("");
    setCategoryFilter("all");
    setPayerFilter("all");
  }, [activeGroupId]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupExpenses
      .filter((e) => {
        if (categoryFilter !== "all" && e.category !== categoryFilter) {
          return false;
        }
        if (payerFilter !== "all" && e.paidBy !== payerFilter) {
          return false;
        }
        if (q) {
          const payerName = personById(e.paidBy)?.name.toLowerCase() ?? "";
          if (
            !e.title.toLowerCase().includes(q) &&
            !payerName.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [groupExpenses, categoryFilter, payerFilter, search, personById]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    categoryFilter !== "all" ||
    payerFilter !== "all";

  const clearFilters = () => {
    setSearch("");
    setCategoryFilter("all");
    setPayerFilter("all");
  };

  const filters: LedgerFilters = {
    search,
    setSearch,
    categoryFilter,
    setCategoryFilter,
    payerFilter,
    setPayerFilter,
  };

  return { filters, filteredExpenses, hasActiveFilters, clearFilters };
}
