import { useCallback, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  computeDirectDebts,
  computeGroupBalances,
  computeSimplifiedDebts,
  expenseStatusOf,
  formatINR,
  getUserImpactOnExpense,
  isActiveExpense,
  settlementStatusOf,
} from "@/core/ledger";
import { ExpenseStatusBadge } from "@/features/group/ExpenseConfirmation";
import { isTokenForUser, useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  Group,
  PaymentNudge,
  Person,
  Settlement,
} from "@/core/types";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { CategoryGlyph, Icon } from "@/ui/Icon";
import { LedgerSkeletonRows } from "@/ui/Skeleton";
import { LIST_SPRING, staggerDelay } from "@/ui/motion";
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
              computeGroupBalances(group.memberIds, groupExpenses, groupSettlements)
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
          err instanceof Error ? err.message : "Could not void settlement",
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

  const filterOptions: { id: ActivityFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "expenses", label: "Expenses" },
    { id: "settlements", label: "Settlements" },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Filter Pills */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center justify-between md:block">
          <div>
            <h1 className="text-headline-lg font-bold text-light-on-surface">
              Activity
            </h1>
            <p className="hidden md:block text-body-sm text-light-on-surface-muted">
              Unified chronological stream across all groups
            </p>
          </div>
          <span className="md:hidden text-label-sm font-semibold text-light-on-surface-muted">
            All groups
          </span>
        </div>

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
                className={`min-h-[48px] md:min-h-[40px] px-3.5 sm:px-4 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                  active
                    ? "bg-obsidian text-on-obsidian border border-transparent"
                    : "bg-light-surface-card border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface"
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
            <h2 className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-muted">
              Reminders ({incomingReminders.length})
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
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-light-surface-card border border-amber/30 flex items-center justify-center shrink-0 text-on-amber-tint">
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
                    {onSettleEdge && currentUserId && !alreadySettled && (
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
                        className="!min-h-[44px] md:!min-h-[36px] !px-3.5"
                      >
                        Settle
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void markNudgeRead(nudge.id)}
                      className="!min-h-[44px] md:!min-h-[36px] !px-3"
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
          <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
            <Icon name="receipt_long" size={20} />
          </div>
          <p className="text-title-md font-semibold text-light-on-surface">
            {filter === "expenses"
              ? "No expenses recorded yet"
              : filter === "settlements"
                ? "No settlements recorded yet"
                : "No activity recorded yet"}
          </p>
          <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
            Expenses and settlements across your groups will appear here in
            chronological order.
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
              <h2 className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-muted">
                {group.label}
              </h2>

              <Card
                variant="elevated"
                padding="none"
                className="divide-y divide-warm-stone overflow-hidden"
              >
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
                        initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={
                          idx < 6
                            ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                            : { duration: 0 }
                        }
                        className="p-3 sm:p-4 flex flex-wrap sm:flex-nowrap items-start md:items-center justify-between gap-3 hover:bg-alabaster/60 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveNav("group", s.groupId)}
                          className="flex items-start md:items-center gap-3 flex-1 min-w-0 basis-[clamp(11rem,55vw,16rem)] rounded-lg text-left cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                        >
                          <div
                            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shrink-0 ${
                              isApplied
                                ? "bg-emerald-tint"
                                : stlStatus === "pending"
                                  ? "bg-amber-tint"
                                  : "bg-light-surface-subtle"
                            }`}
                          >
                            <Icon
                              name={
                                isApplied
                                  ? "check_circle"
                                  : stlStatus === "pending"
                                    ? "payments"
                                    : "close"
                              }
                              size={20}
                              filled={isApplied}
                              className={
                                isApplied
                                  ? "text-on-emerald-tint"
                                  : stlStatus === "pending"
                                    ? "text-on-amber-tint"
                                    : "text-light-on-surface-muted"
                              }
                            />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-title-md font-semibold text-light-on-surface">
                                {isApplied
                                  ? `${fromName} settled with ${toName}`
                                  : `${fromName} paid ${toName}`}
                              </p>
                              {!isPendingSync && (
                                <SettlementStatusBadge settlement={s} />
                              )}
                              {s.note && (
                                <Badge variant="emerald" size="sm">
                                  {s.note}
                                </Badge>
                              )}
                              {isPendingSync && (
                                <Badge variant="amber" size="sm" dot>
                                  Pending sync
                                </Badge>
                              )}
                            </div>
                            {grp && (
                              <p className="text-body-sm text-light-on-surface-muted truncate">
                                {grp.name}
                              </p>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0 ml-auto">
                          <CurrencyText
                            amount={s.amount}
                            className={`text-mono-md font-semibold shrink-0 ${
                              isApplied
                                ? "text-light-success"
                                : isClosed
                                  ? "text-light-on-surface-muted line-through"
                                  : "text-light-on-surface"
                            }`}
                          />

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
                                  <span>Void</span>
                                </>
                              }
                              confirmLabel="Confirm void"
                              cancelLabel="Cancel"
                              variant="danger"
                              busy={voidingId === s.id}
                              busyLabel="Voiding..."
                              ariaLabel={`Void settlement from ${fromName} to ${toName}`}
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
                      initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        idx < 6
                          ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                          : { duration: 0 }
                      }
                      onClick={() =>
                        onInspectExpense
                          ? onInspectExpense(e)
                          : setActiveNav("group", e.groupId)
                      }
                      className="w-full text-left p-3 sm:p-4 flex items-start md:items-center justify-between gap-3 hover:bg-alabaster/60 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-obsidian"
                    >
                      <div className="flex items-start md:items-center gap-3 min-w-0">
                        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center shrink-0">
                          <CategoryGlyph
                            category={e.category}
                            size={19}
                            className="text-light-on-surface"
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-title-md font-semibold text-light-on-surface truncate">
                              {e.title}
                            </p>
                            {grp && (
                              <Badge variant="neutral" size="sm">
                                {grp.name}
                              </Badge>
                            )}
                            {isPendingSync && (
                              <Badge variant="amber" size="sm" dot>
                                Pending sync
                              </Badge>
                            )}
                            <ExpenseStatusBadge
                              expense={e}
                              people={people}
                              currentUserId={currentUserId}
                            />
                          </div>
                          <p className="text-body-sm text-light-on-surface-muted">
                            Paid by {payerName}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {!expenseIsActive ? (
                          <span className="text-label-sm font-semibold text-light-on-surface-muted block">
                            Not counted
                          </span>
                        ) : Math.abs(impact) < 0.01 ? (
                          <span className="font-mono text-mono-md text-light-on-surface-muted tabular-mono block">
                            —
                          </span>
                        ) : (
                          <CurrencyText
                            amount={impact}
                            showSign
                            semantic
                            className="text-mono-md font-semibold block"
                          />
                        )}
                        <span className="text-mono-sm font-mono text-light-on-surface-muted tabular-mono block">
                          Total <CurrencyText amount={e.amount} />
                        </span>
                      </div>
                    </motion.button>
                  );
                })}
              </Card>
            </section>
            ));
          })()}
        </div>
      )}
    </div>
  );
}
