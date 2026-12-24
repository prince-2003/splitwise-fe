import { useCallback, useMemo } from "react";
import { AnimatePresence } from "motion/react";
import { useAppStore } from "@/store";
import type { Expense, Person } from "@/domain/types";
import { ExpenseRow } from "@/features/expenses/ExpenseRow";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyArt } from "@/components/EmptyArt";
import { Icon } from "@/components/Icon";
import { MAX_LAYOUT_ROWS, useListReady } from "@/components/motion";
import { LedgerSkeletonRows } from "@/components/Skeleton";
import { SkeletonHandoff } from "@/components/SkeletonHandoff";

interface ExpensesSectionProps {
  expenses: Expense[];
  people: Person[];
  memberIds: string[];
  isLoading: boolean;
  hasWriteAccess: boolean;
  isArchived: boolean;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  rowState: {
    expandedId: string | null;
    setExpandedId: React.Dispatch<React.SetStateAction<string | null>>;
    recentlySyncedIds: Set<string>;
  };
  paging: {
    hasMore: boolean;
    loadingOlder: boolean;
    onLoadOlder: () => void;
  };
  onNewExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onInspectExpense: (expense: Expense) => void;
}

/** Filtered expense cards, empty states and "load older" pagination. */
export function ExpensesSection({
  expenses: filteredExpenses,
  people,
  memberIds,
  isLoading,
  hasWriteAccess,
  isArchived,
  hasActiveFilters,
  onClearFilters,
  rowState: { expandedId, setExpandedId, recentlySyncedIds },
  paging: { hasMore, loadingOlder, onLoadOlder },
  onNewExpense,
  onEditExpense,
  onInspectExpense,
}: ExpensesSectionProps) {
  const { currentUser, pendingQueue, deleteExpense } = useAppStore();
  const currentUserId = currentUser?.id ?? "";
  const canAddExpenseInActiveGroup = hasWriteAccess && !isArchived;

  const pendingExpenseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of pendingQueue) {
      if (q.type === "ADD_EXPENSE") ids.add(q.tempId);
      if (q.type === "UPDATE_EXPENSE") ids.add(q.expenseId);
    }
    return ids;
  }, [pendingQueue]);

  const handleDeleteExpense = useCallback(
    async (groupId: string, expenseId: string) => {
      await deleteExpense(groupId, expenseId);
      setExpandedId((cur) => (cur === expenseId ? null : cur));
    },
    [deleteExpense, setExpandedId]
  );

  const listReady = useListReady(filteredExpenses.length > 0);
  const animateLayout = filteredExpenses.length < MAX_LAYOUT_ROWS;

  return (
    <section aria-label="Group expenses" className="space-y-3">
      <h2 className="sr-only">Expenses</h2>
      <SkeletonHandoff
        loading={isLoading && filteredExpenses.length === 0}
        skeleton={<LedgerSkeletonRows count={4} />}
      >
          {filteredExpenses.length === 0 ? (
          <Card
            variant="elevated"
            padding="lg"
            className="py-12 text-center space-y-2.5"
          >
            <EmptyArt kind={hasActiveFilters ? "no-results" : "no-expenses"} />
            <p className="text-title-md font-semibold text-light-on-surface">
              {hasActiveFilters ? "No matching expenses" : "No expenses yet"}
            </p>
            <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
              {hasActiveFilters
                ? "Try clearing your search or category filters."
                : canAddExpenseInActiveGroup
                ? "Add an expense to start tracking splits in this group."
                : "Expenses recorded in this group will appear here."}
            </p>
            {hasActiveFilters && (
              <div className="pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onClearFilters}
                >
                  Clear filters
                </Button>
              </div>
            )}
            {!hasActiveFilters && canAddExpenseInActiveGroup && (
              <div className="pt-1">
                <Button variant="primary" size="sm" onClick={onNewExpense}>
                  <Icon name="add" size={16} />
                  <span>Add expense</span>
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <div className="space-y-3">
            <AnimatePresence>
            {filteredExpenses.map((expense, idx) => (
              <ExpenseRow
                key={expense.id}
                index={idx}
                listReady={listReady}
                animateLayout={animateLayout}
                expense={expense}
                people={people}
                memberIds={memberIds}
                currentUserId={currentUserId}
                isExpanded={expandedId === expense.id}
                onToggle={() =>
                  setExpandedId((cur) =>
                    cur === expense.id ? null : expense.id
                  )
                }
                isPendingSync={
                  expense.id.startsWith("offline_") ||
                  pendingExpenseIds.has(expense.id)
                }
                isRecentlySynced={recentlySyncedIds.has(expense.id)}
                hasWriteAccess={hasWriteAccess}
                isArchived={isArchived}
                onEdit={onEditExpense}
                onInspect={onInspectExpense}
                onDelete={handleDeleteExpense}
              />
            ))}
            </AnimatePresence>
          </div>
        )}

        {hasMore && (
          <div className="no-print flex justify-center pt-1">
            <Button
              variant="secondary"
              size="sm"
              loading={loadingOlder}
              loadingText="Loading older expenses..."
              onClick={() => void onLoadOlder()}
            >
              Load older expenses
            </Button>
          </div>
        )}
      </SkeletonHandoff>
    </section>
  );
}
