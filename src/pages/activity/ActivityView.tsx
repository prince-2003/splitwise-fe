import { useCallback, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { settlementStatusOf } from "@/domain/ledger/balances";
import { isTokenForUser, useAppStore } from "@/store";
import type {
  DebtEdge,
  Expense,
  Group,
  PaymentNudge,
  Person,
  Settlement,
} from "@/domain/types";
import { Card } from "@/components/Card";
import { EmptyArt } from "@/components/EmptyArt";
import { LedgerSkeletonRows } from "@/components/Skeleton";
import { MAX_LAYOUT_ROWS, useListReady } from "@/components/motion";
import type { ActivityFilter } from "@/pages/activity/activityFeed";
import { buildActivityFeed } from "@/pages/activity/activityFeed";
import { useReminderDebts } from "@/pages/activity/useReminderDebts";
import { ChangeNotices } from "@/pages/activity/ChangeNotices";
import { PaymentReminders } from "@/pages/activity/PaymentReminders";
import { SettlementItem } from "@/pages/activity/SettlementItem";
import { ExpenseItem } from "@/pages/activity/ExpenseItem";

export interface ActivityViewProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  nudges?: PaymentNudge[];
  isLoading?: boolean;
  onInspectExpense?: (expense: Expense) => void;
  onSettleEdge?: (edge: DebtEdge, groupId: string) => void;
  /** Groups whose ledger is still only partly loaded (balances not final). */
  incompleteGroupIds?: ReadonlySet<string>;
}

export function ActivityView({
  groups,
  people,
  expenses,
  settlements,
  nudges = [],
  isLoading = false,
  onInspectExpense,
  onSettleEdge,
  incompleteGroupIds,
}: ActivityViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const pendingQueue = useAppStore((s) => s.pendingQueue);
  const voidSettlement = useAppStore((s) => s.voidSettlement);
  const pushToast = useAppStore((s) => s.pushToast);

  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [voidingId, setVoidingId] = useState<string | null>(null);

  const currentUserId = currentUser?.id ?? "";

  const accessibleGroupIds = useMemo(
    () =>
      new Set(
        groups
          .filter((g) => isTokenForUser(tokens[g.id], currentUserId))
          .map((g) => g.id)
      ),
    [groups, tokens, currentUserId]
  );

  const pendingExpenseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of pendingQueue) {
      if (q.type === "ADD_EXPENSE") ids.add(q.tempId);
      if (q.type === "UPDATE_EXPENSE") ids.add(q.expenseId);
    }
    return ids;
  }, [pendingQueue]);

  const groupById = useCallback(
    (id: string) => groups.find((g) => g.id === id),
    [groups]
  );

  const { incomingReminders, currentDebtByNudge, awaitingNudgeIds } = useReminderDebts({
    currentUserId,
    nudges,
    groupById,
    accessibleGroupIds,
    incompleteGroupIds,
    expenses,
    settlements,
  });

  const canVoidSettlement = useCallback(
    (s: Settlement) => {
      const group = groupById(s.groupId);
      return (
        !!currentUserId &&
        // Only confirmed settlements can be voided; pending ones are cancelled/rejected instead.
        settlementStatusOf(s) === "confirmed" &&
        !group?.archivedAt &&
        !s.id.startsWith("offline_") &&
        isTokenForUser(tokens[s.groupId], currentUserId, true) &&
        (s.from === currentUserId ||
          s.to === currentUserId ||
          group?.owner === currentUserId)
      );
    },
    [currentUserId, tokens, groupById]
  );

  const handleVoidSettlement = useCallback(
    async (groupId: string, settlementId: string) => {
      setVoidingId(settlementId);
      try {
        await voidSettlement(groupId, settlementId);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : "Could not undo the payment",
          "error"
        );
      } finally {
        setVoidingId((cur) => (cur === settlementId ? null : cur));
      }
    },
    [voidSettlement, pushToast]
  );

  const groupedItems = useMemo(
    () => buildActivityFeed(expenses, settlements, accessibleGroupIds, filter),
    [expenses, settlements, accessibleGroupIds, filter]
  );

  const listReady = useListReady(groupedItems.length > 0);
  const animateLayout =
    groupedItems.reduce((n, g) => n + g.items.length, 0) < MAX_LAYOUT_ROWS;

  const filterOptions: { id: ActivityFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "expenses", label: "Expenses" },
    { id: "settlements", label: "Settlements" },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Filter Pills */}
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="text-headline-lg font-bold text-light-on-surface">
          Activity
        </h1>

        <div
          role="group"
          aria-label="Filter activity"
          className="min-w-0 max-w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {filterOptions.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(opt.id)}
                className={`min-h-tap md:min-h-control-sm min-w-tap md:min-w-0 px-3.5 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                  active
                    ? "bg-obsidian text-on-obsidian"
                    : "bg-light-surface-subtle text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </header>

      {incomingReminders.length > 0 && (
        <PaymentReminders
          reminders={incomingReminders}
          currentDebtByNudge={currentDebtByNudge}
          awaitingNudgeIds={awaitingNudgeIds}
          people={people}
          groupById={groupById}
          currentUserId={currentUserId}
          onSettleEdge={onSettleEdge}
        />
      )}

      <ChangeNotices
        notices={nudges.filter(
          (n) => n.kind && !n.readAt && (!currentUserId || n.to === currentUserId)
        )}
        expenses={expenses}
        groupById={groupById}
        onInspectExpense={onInspectExpense}
      />

      {/* Chronological Grouped Stream */}
      {isLoading && groupedItems.length === 0 ? (
        <LedgerSkeletonRows count={5} />
      ) : groupedItems.length === 0 ? (
        <Card
          variant="elevated"
          padding="lg"
          className="py-12 px-5 text-center space-y-3"
        >
          <EmptyArt kind={filter === "all" ? "no-activity" : "no-results"} />
          <p className="text-title-md font-semibold text-light-on-surface">
            {filter === "expenses"
              ? "No expenses yet"
              : filter === "settlements"
                ? "No settlements yet"
                : "No activity yet"}
          </p>
          <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
            Expenses and payments from your groups show up here.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {(() => {
            let rowIndex = 0;
            return groupedItems.map((group) => (
            <section
              key={group.dateKey}
              aria-label={group.label}
              className="space-y-2"
            >
              <h2 className="text-label-sm font-semibold text-light-on-surface-muted">
                {group.label}
              </h2>

              <Card
                variant="elevated"
                padding="none"
                className="divide-y divide-warm-stone overflow-hidden"
              >
                <AnimatePresence>
                {group.items.map((item) => {
                  const idx = rowIndex++;
                  if (item.kind === "settlement") {
                    const s = item.data;
                    return (
                      <SettlementItem
                        key={`stl-${s.id}`}
                        settlement={s}
                        people={people}
                        group={groupById(s.groupId)}
                        currentUserId={currentUserId}
                        index={idx}
                        listReady={listReady}
                        animateLayout={animateLayout}
                        voiding={voidingId === s.id}
                        canVoid={canVoidSettlement(s)}
                        onVoid={handleVoidSettlement}
                      />
                    );
                  }

                  const e = item.data;
                  return (
                    <ExpenseItem
                      key={`exp-${e.id}`}
                      expense={e}
                      people={people}
                      group={groupById(e.groupId)}
                      currentUserId={currentUserId}
                      index={idx}
                      listReady={listReady}
                      animateLayout={animateLayout}
                      isPendingSync={
                        e.id.startsWith("offline_") || pendingExpenseIds.has(e.id)
                      }
                      onInspectExpense={onInspectExpense}
                    />
                  );
                })}
                </AnimatePresence>
              </Card>
            </section>
            ));
          })()}
        </div>
      )}
    </div>
  );
}
