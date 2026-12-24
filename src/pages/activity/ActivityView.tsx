import { useCallback, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  computeDirectDebts,
  computeSimplifiedDebts,
  expenseStatusOf,
  getUserImpactOnExpense,
  isActiveExpense,
  settlementStatusOf,
} from "@/domain/ledger/balances";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import { formatINR } from "@/domain/ledger/format";
import { ExpenseStatusBadge } from "@/features/expenses/ExpenseConfirmation";
import { isTokenForUser, useAppStore } from "@/store";
import type {
  DebtEdge,
  Expense,
  Group,
  PaymentNudge,
  Person,
  Settlement,
} from "@/domain/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmAction } from "@/components/ConfirmAction";
import { CurrencyText } from "@/components/CurrencyText";
import { EmptyArt } from "@/components/EmptyArt";
import { StatusTag } from "@/components/StatusTag";
import { CategoryGlyph, Icon } from "@/components/Icon";
import { LedgerSkeletonRows } from "@/components/Skeleton";
import { MAX_LAYOUT_ROWS, rowMotionProps, useListReady } from "@/components/motion";
import {
  PendingSettlementActions,
  SettlementStatusBadge,
} from "@/features/settlements/PendingSettlements";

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

type ActivityFilter = "all" | "expenses" | "settlements";

type ActivityItem =
  | { kind: "expense"; sortKey: string; dateKey: string; data: Expense }
  | { kind: "settlement"; sortKey: string; dateKey: string; data: Settlement };

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateGroupHeader(dateKey: string): string {
  const now = new Date();
  const todayKey = toLocalYmd(now);
  if (dateKey === todayKey) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dateKey === toLocalYmd(yesterday)) return "Yesterday";

  const parsed = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year:
      parsed.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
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
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const voidSettlement = useAppStore((s) => s.voidSettlement);
  const markNudgeRead = useAppStore((s) => s.markNudgeRead);
  const pushToast = useAppStore((s) => s.pushToast);
  const simplifyDebts = useAppStore((s) => s.simplifyDebts);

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

  const personById = (id: string) => people.find((p) => p.id === id);
  const groupById = useCallback(
    (id: string) => groups.find((g) => g.id === id),
    [groups]
  );

  const incomingReminders = useMemo(
    () =>
      nudges
        .filter((n) => !n.readAt && (!currentUserId || n.to === currentUserId))
        .slice()
        .sort((a, b) =>
          a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
        ),
    [nudges, currentUserId]
  );

  // What the current user owes each reminder's sender *now*, using the same
  // debt view as the group screen. A reminder's own amount is a snapshot from
  // when it was sent and can be stale after other expenses or settlements.
  // `null` means the ledger isn't fully loaded, so fall back to the snapshot.
  const currentDebtByNudge = useMemo(() => {
    const out = new Map<string, number | null>();
    if (!currentUserId || incomingReminders.length === 0) return out;
    const edgesByGroup = new Map<string, DebtEdge[]>();
    for (const nudge of incomingReminders) {
      const group = groupById(nudge.groupId);
      const groupExpenses = expenses.filter((e) => e.groupId === nudge.groupId);
      // No group, no access, a partly loaded ledger, or nothing loaded at all:
      // we can't tell what's owed, so trust the reminder's own amount.
      if (
        !group ||
        !accessibleGroupIds.has(nudge.groupId) ||
        incompleteGroupIds?.has(nudge.groupId) ||
        groupExpenses.length === 0
      ) {
        out.set(nudge.id, null);
        continue;
      }
      let edges = edgesByGroup.get(nudge.groupId);
      if (!edges) {
        const groupSettlements = settlements.filter(
          (s) => s.groupId === nudge.groupId
        );
        edges = simplifyDebts
          ? computeSimplifiedDebts(
              computeGroupBalancesWithKitty(group, groupExpenses, groupSettlements).balances
            )
          : computeDirectDebts(groupExpenses, groupSettlements);
        edgesByGroup.set(nudge.groupId, edges);
      }
      const edge = edges.find(
        (e) => e.from === currentUserId && e.to === nudge.from
      );
      out.set(nudge.id, edge ? edge.amount : 0);
    }
    return out;
  }, [
    currentUserId,
    incomingReminders,
    groupById,
    accessibleGroupIds,
    incompleteGroupIds,
    expenses,
    settlements,
    simplifyDebts,
  ]);

  const canVoidSettlement = useCallback(
    (s: Settlement) => {
      const group = groupById(s.groupId);
      return (
        !!currentUserId &&
        // Only confirmed settlements can be voided; pending ones are cancelled/rejected instead.
        settlementStatusOf(s) === "confirmed" &&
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

  const groupedItems = useMemo(() => {
    const items: ActivityItem[] = [];

    if (filter === "all" || filter === "expenses") {
      for (const e of expenses) {
        if (!accessibleGroupIds.has(e.groupId)) continue;
        const dateKey = (e.date || e.createdAt || "").slice(0, 10);
        items.push({
          kind: "expense",
          sortKey: e.createdAt || `${dateKey}T00:00:00.000Z`,
          dateKey,
          data: e,
        });
      }
    }

    if (filter === "all" || filter === "settlements") {
      for (const s of settlements) {
        if (!accessibleGroupIds.has(s.groupId)) continue;
        const dateKey = (s.date || s.settledAt || "").slice(0, 10);
        items.push({
          kind: "settlement",
          sortKey: s.settledAt || `${dateKey}T23:59:59.000Z`,
          dateKey,
          data: s,
        });
      }
    }

    items.sort((a, b) =>
      a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0
    );

    const buckets: { dateKey: string; label: string; items: ActivityItem[] }[] =
      [];
    const indexByDate = new Map<string, number>();

    for (const item of items) {
      const idx = indexByDate.get(item.dateKey);
      if (idx === undefined) {
        indexByDate.set(item.dateKey, buckets.length);
        buckets.push({
          dateKey: item.dateKey,
          label: formatDateGroupHeader(item.dateKey),
          items: [item],
        });
      } else {
        buckets[idx].items.push(item);
      }
    }

    return buckets;
  }, [expenses, settlements, accessibleGroupIds, filter]);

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

      {/* Incoming Payment Reminders */}
      {incomingReminders.length > 0 && (
        <section aria-label="Payment reminders" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-label-sm font-semibold text-light-on-surface-muted">
              Reminders
            </h2>
          </div>
          <div className="space-y-2">
            {incomingReminders.map((nudge) => {
              const senderName =
                nudge.fromName ||
                personById(nudge.from)?.name ||
                "A group member";
              const groupName =
                nudge.groupName ||
                groupById(nudge.groupId)?.name ||
                "your group";
              const currentDebt = currentDebtByNudge.get(nudge.id) ?? null;
              const settleAmount = currentDebt ?? nudge.amount;
              const alreadySettled = currentDebt === 0;

              return (
                <Card
                  key={nudge.id}
                  variant="amber"
                  padding="md"
                  className="!border-transparent p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-light-surface-card flex items-center justify-center shrink-0 text-on-amber-tint">
                      <Icon name="notifications" size={18} />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-body-sm font-semibold text-on-amber-tint">
                        {senderName} reminded you to settle{" "}
                        {formatINR(nudge.amount)} in {groupName}
                      </p>
                      {alreadySettled ? (
                        <p className="text-body-sm text-on-amber-tint/90">
                          You don&rsquo;t owe {senderName} anything now.
                        </p>
                      ) : (
                        currentDebt !== null &&
                        currentDebt !== nudge.amount && (
                          <p className="text-body-sm text-on-amber-tint/90">
                            You owe {formatINR(currentDebt)} now.
                          </p>
                        )
                      )}
                      {nudge.message && (
                        <p className="text-body-sm text-on-amber-tint/90">
                          &ldquo;{nudge.message}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {onSettleEdge && currentUserId && !alreadySettled && !personById(nudge.from)?.deleted && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          // The reminder is cleared once the settlement is
                          // actually recorded, not when the sheet opens.
                          onSettleEdge(
                            {
                              from: currentUserId,
                              to: nudge.from,
                              amount: settleAmount,
                            },
                            nudge.groupId
                          )
                        }
                        className="md:!min-h-control-sm !px-3.5"
                      >
                        Settle
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void markNudgeRead(nudge.id)}
                      className="md:!min-h-control-sm !px-3"
                    >
                      Dismiss
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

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
                    const fromName =
                      s.from === currentUserId
                        ? "You"
                        : personById(s.from)?.name.split(" ")[0] ?? "?";
                    const toName =
                      s.to === currentUserId
                        ? "You"
                        : personById(s.to)?.name.split(" ")[0] ?? "?";
                    const grp = groupById(s.groupId);
                    const isPendingSync = s.id.startsWith("offline_");
                    const allowVoid = canVoidSettlement(s);
                    const stlStatus = settlementStatusOf(s);
                    const isApplied = stlStatus === "confirmed";
                    const isClosed =
                      stlStatus === "rejected" ||
                      stlStatus === "cancelled" ||
                      stlStatus === "voided";
                    const counterpartyId =
                      s.to === currentUserId ? s.from : s.to;
                    const counterpartyName =
                      personById(counterpartyId)?.name.split(" ")[0] ?? undefined;

                    return (
                      <motion.div
                        key={`stl-${s.id}`}
                        {...rowMotionProps(idx, listReady, animateLayout)}
                        className="px-3.5 py-3 sm:px-4 space-y-2 hover:bg-alabaster/60 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveNav("group", s.groupId)}
                          className="w-full min-h-tap flex items-center gap-3 min-w-0 rounded-lg text-left cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                        >
                          <div
                            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 ${
                              isClosed ? "bg-light-surface-subtle" : "bg-emerald-tint"
                            }`}
                          >
                            <Icon
                              name={isClosed ? "close" : "payments"}
                              size={18}
                              className={
                                isClosed
                                  ? "text-light-on-surface-muted"
                                  : "text-on-emerald-tint"
                              }
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-title-md text-light-on-surface truncate">
                              <span className="font-semibold">{fromName}</span>{" "}
                              {isApplied ? "settled with" : "paid"}{" "}
                              <span className="font-semibold">
                                {toName === "You" ? "you" : toName}
                              </span>
                            </p>
                            <p className="text-body-sm text-light-on-surface-muted truncate">
                              {[grp?.name, s.note].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                          <div className="shrink-0 flex flex-col items-end gap-0.5">
                            <CurrencyText
                              amount={s.amount}
                              className={`text-mono-md font-semibold ${
                                isApplied
                                  ? "text-light-success"
                                  : isClosed
                                    ? "text-light-on-surface-muted line-through"
                                    : "text-light-on-surface"
                              }`}
                            />
                            {!isPendingSync && (
                              <SettlementStatusBadge settlement={s} />
                            )}
                            {isPendingSync && (
                              <StatusTag tone="amber">Syncing</StatusTag>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center justify-end gap-1.5 empty:hidden">
                          <PendingSettlementActions
                            settlement={s}
                            counterpartyName={counterpartyName}
                            archived={!!grp?.archivedAt}
                          />

                          {allowVoid && (
                            <ConfirmAction
                              idleLabel={
                                <>
                                  <Icon name="delete" size={13} />
                                  <span>Undo payment</span>
                                </>
                              }
                              confirmLabel="Confirm undo"
                              cancelLabel="Cancel"
                              variant="danger"
                              compact
                              busy={voidingId === s.id}
                              busyLabel="Undoing..."
                              ariaLabel={`Undo payment from ${fromName} to ${toName}`}
                              onConfirm={() =>
                                handleVoidSettlement(s.groupId, s.id)
                              }
                            />
                          )}
                        </div>
                      </motion.div>
                    );
                  }

                  const e = item.data;
                  const impact = currentUserId
                    ? getUserImpactOnExpense(e, currentUserId)
                    : 0;
                  const payerName =
                    e.paidBy === currentUserId
                      ? "You"
                      : personById(e.paidBy)?.name.split(" ")[0] ?? "?";
                  const grp = groupById(e.groupId);
                  const isPendingSync =
                    e.id.startsWith("offline_") ||
                    pendingExpenseIds.has(e.id);
                  const expenseIsActive = isActiveExpense(e);

                  return (
                    <motion.button
                      key={`exp-${e.id}`}
                      data-expense-status={expenseStatusOf(e)}
                      type="button"
                      {...rowMotionProps(idx, listReady, animateLayout)}
                      onClick={() =>
                        onInspectExpense
                          ? onInspectExpense(e)
                          : setActiveNav("group", e.groupId)
                      }
                      className="w-full text-left px-3.5 py-3 sm:px-4 flex items-center justify-between gap-3 hover:bg-alabaster/60 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-obsidian"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-light-surface-subtle flex items-center justify-center shrink-0">
                          <CategoryGlyph
                            category={e.category}
                            size={18}
                            className="text-light-on-surface"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-title-md font-semibold text-light-on-surface truncate">
                            {e.title}
                          </p>
                          <p className="text-body-sm text-light-on-surface-muted truncate">
                            {grp ? `${grp.name} · ` : ""}
                            {payerName} paid{" "}
                            <span>{formatINR(e.amount)}</span>
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {isPendingSync ? (
                          <StatusTag tone="amber">Syncing</StatusTag>
                        ) : !expenseIsActive ? (
                          <ExpenseStatusBadge
                            expense={e}
                            people={people}
                            currentUserId={currentUserId}
                          />
                        ) : Math.abs(impact) < 0.01 ? (
                          <span className="text-mono-md text-light-on-surface-muted block">
                            <span aria-hidden="true">—</span>
                            <span className="sr-only">No change for you</span>
                          </span>
                        ) : (
                          <CurrencyText
                            amount={impact}
                            showSign
                            semantic
                            className="text-mono-md font-semibold block"
                          />
                        )}
                      </div>
                    </motion.button>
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
