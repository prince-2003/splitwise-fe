import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { CATEGORY_META } from "@/core/categories";
import { formatINR, formatShortDate } from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  ExpenseCategory,
  Group,
  Person,
  Settlement,
} from "@/core/types";
import { ExpenseRow } from "@/features/group/ExpenseRow";
import { NetPositionAndSettlementsPanel } from "@/features/shell/RightInspector";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon, type IconName } from "@/ui/Icon";
import { LedgerSkeletonRows, SkeletonLine } from "@/ui/Skeleton";
import { SelectDropdown } from "@/ui/SelectDropdown";
import { SNAPPY_SPRING } from "@/ui/motion";

function getGroupIconName(category: string): IconName {
  const c = category.toLowerCase();
  if (["trip", "travel", "vacation"].includes(c)) return "flight";
  if (["rent", "apartment", "house", "home", "stay"].includes(c)) return "home";
  if (["food", "restaurant", "dinner"].includes(c)) return "restaurant";
  if (["groceries"].includes(c)) return "shopping_cart";
  if (["utilities", "bills"].includes(c)) return "bolt";
  if (["entertainment", "movie", "sports", "badminton"].includes(c)) {
    return "movie";
  }
  return "receipt_long";
}

export interface GroupLedgerViewProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  groupErrors: Record<string, string>;
  hasMoreExpensesByGroup: Record<string, boolean>;
  loadingOlderGroupId: string | null;
  isLoading: boolean;
  onLoadOlderExpenses: (groupId: string) => Promise<void>;
  onNewExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onNewGroup: () => void;
  onAddMemberToGroup: (groupId: string) => void;
  onShareGroup: (groupId: string) => void;
  onViewMembers: (groupId: string) => void;
  onJoinGroup: (groupId: string) => void;
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  focusedExpenseId?: string | null;
  onClearFocusedExpense?: () => void;
}

/**
 * Group-scoped Stitch ledger view with header actions, mobile segmented tabs,
 * access/join/error banners, search & category/payer filters, expandable
 * expense cards, pagination, and recorded settlements history.
 */
export function GroupLedgerView({
  groups,
  people,
  expenses,
  settlements,
  groupErrors,
  hasMoreExpensesByGroup,
  loadingOlderGroupId,
  isLoading,
  onLoadOlderExpenses,
  onEditExpense,
  onNewGroup,
  onShareGroup,
  onJoinGroup,
  onSettleEdge,
  focusedExpenseId = null,
  onClearFocusedExpense,
}: GroupLedgerViewProps) {
  const {
    currentUser,
    tokens,
    pendingQueue,
    activeGroupId,
    simplifyDebts,
    setActiveNav,
    toggleSimplifyDebts,
    deleteExpense,
    voidSettlement,
    pushToast,
  } = useAppStore();

  const currentUserId = currentUser?.id ?? "";

  const [mobileTab, setMobileTab] = useState<"expenses" | "balances">(
    "expenses"
  );
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "all">(
    "all"
  );
  const [payerFilter, setPayerFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [recentlySyncedIds, setRecentlySyncedIds] = useState<Set<string>>(
    () => new Set()
  );

  const seenSignaturesRef = useRef<Map<string, string>>(new Map());
  const initializedGroupRef = useRef<string | null>(null);
  const syncTimersRef = useRef<Map<string, number>>(new Map());

  const clearSyncTimers = useCallback(() => {
    for (const timerId of syncTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    syncTimersRef.current.clear();
  }, []);

  useEffect(() => {
    clearSyncTimers();
    seenSignaturesRef.current.clear();
    initializedGroupRef.current = null;
    setRecentlySyncedIds(new Set());
  }, [activeGroupId, clearSyncTimers]);

  useEffect(() => {
    return () => {
      clearSyncTimers();
    };
  }, [clearSyncTimers]);

  useEffect(() => {
    setMobileTab("expenses");
    setSearch("");
    setCategoryFilter("all");
    setPayerFilter("all");
    setExpandedId(null);
  }, [activeGroupId]);

  const personById = useCallback(
    (id: string) => people.find((p) => p.id === id),
    [people]
  );

  const activeGroup = useMemo(
    () =>
      activeGroupId ? groups.find((g) => g.id === activeGroupId) ?? null : null,
    [groups, activeGroupId]
  );

  const activeGroupTokens = activeGroup ? tokens[activeGroup.id] : undefined;
  const hasWriteAccess = Boolean(
    activeGroup && isTokenForUser(activeGroupTokens, currentUserId, true)
  );
  const hasGroupSecret = Boolean(activeGroupTokens?.groupSecret);
  const canAddExpenseInActiveGroup = hasWriteAccess;

  const pendingExpenseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of pendingQueue) {
      if (q.type === "ADD_EXPENSE") ids.add(q.tempId);
      if (q.type === "UPDATE_EXPENSE") ids.add(q.expenseId);
    }
    return ids;
  }, [pendingQueue]);

  const activeGroupMembers = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.memberIds
      .map((id) => personById(id))
      .filter((p): p is Person => Boolean(p));
  }, [activeGroup, personById]);

  const groupExpenses = useMemo(() => {
    if (!activeGroup) return [];
    return expenses.filter((e) => e.groupId === activeGroup.id);
  }, [expenses, activeGroup]);

  useEffect(() => {
    if (!focusedExpenseId || !activeGroup) return;
    if (!groupExpenses.some((e) => e.id === focusedExpenseId)) return;

    setMobileTab("expenses");
    setExpandedId(focusedExpenseId);

    const raf = window.requestAnimationFrame(() => {
      const escapedId = focusedExpenseId.replace(/"/g, '\\"');
      const el = document.querySelector(`[data-expense-id="${escapedId}"]`);
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      onClearFocusedExpense?.();
    });

    return () => window.cancelAnimationFrame(raf);
  }, [focusedExpenseId, activeGroup, groupExpenses, onClearFocusedExpense]);

  useEffect(() => {
    if (!activeGroup) return;

    const serverExpenses = groupExpenses.filter(
      (e) => !e.id.startsWith("offline_")
    );

    if (initializedGroupRef.current !== activeGroup.id) {
      if (serverExpenses.length === 0) return;
      const initialMap = new Map<string, string>();
      for (const e of serverExpenses) {
        initialMap.set(e.id, `${e.version ?? ""}:${e.amount}:${e.title}`);
      }
      seenSignaturesRef.current = initialMap;
      initializedGroupRef.current = activeGroup.id;
      return;
    }

    const changedIds: string[] = [];
    const nextSeen = new Map<string, string>();
    for (const e of serverExpenses) {
      const sig = `${e.version ?? ""}:${e.amount}:${e.title}`;
      nextSeen.set(e.id, sig);
      if (seenSignaturesRef.current.get(e.id) !== sig) {
        changedIds.push(e.id);
      }
    }
    seenSignaturesRef.current = nextSeen;

    if (changedIds.length === 0) return;

    setRecentlySyncedIds((prev) => {
      const next = new Set(prev);
      for (const id of changedIds) next.add(id);
      return next;
    });

    for (const id of changedIds) {
      const existingTimer = syncTimersRef.current.get(id);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      const timerId = window.setTimeout(() => {
        syncTimersRef.current.delete(id);
        setRecentlySyncedIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, 1800);
      syncTimersRef.current.set(id, timerId);
    }
  }, [activeGroup, groupExpenses]);

  const totalSpend = useMemo(
    () => groupExpenses.reduce((sum, e) => sum + e.amount, 0),
    [groupExpenses]
  );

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

  const groupSettlements = useMemo(() => {
    if (!activeGroup) return [];
    return settlements
      .filter((s) => s.groupId === activeGroup.id)
      .slice(0, 10);
  }, [settlements, activeGroup]);

  const canVoidSettlement = useCallback(
    (s: Settlement) => {
      if (!currentUserId || s.id.startsWith("offline_")) return false;
      if (!activeGroup || !hasWriteAccess) return false;
      const ownerId = activeGroup.owner || activeGroup.memberIds[0];
      return (
        s.from === currentUserId ||
        s.to === currentUserId ||
        ownerId === currentUserId
      );
    },
    [currentUserId, activeGroup, hasWriteAccess]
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

  const handleDeleteExpense = useCallback(
    async (groupId: string, expenseId: string) => {
      await deleteExpense(groupId, expenseId);
      setExpandedId((cur) => (cur === expenseId ? null : cur));
    },
    [deleteExpense]
  );

  if (!activeGroup) {
    if (isLoading) {
      return (
        <div className="space-y-4">
          <SkeletonLine className="h-12 w-56 rounded-xl" />
          <LedgerSkeletonRows count={4} />
        </div>
      );
    }

    return (
      <Card variant="elevated" padding="lg" className="text-center space-y-3 py-12">
        <div className="w-11 h-11 rounded-xl bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
          <Icon name="receipt_long" size={20} />
        </div>
        <div className="space-y-1">
          <h1 className="text-title-md font-semibold text-light-on-surface">
            {groups.length === 0 ? "No groups on your account yet" : "Group not found"}
          </h1>
          <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
            {groups.length === 0
              ? "Create your first trip or flat group to start splitting expenses."
              : "This group may have been removed or its invite link expired."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {currentUser && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setActiveNav("dashboard", null)}
            >
              <Icon name="arrow_back" size={16} />
              <span>All Groups</span>
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onNewGroup}>
            <Icon name="add" size={16} />
            <span>Create Group</span>
          </Button>
        </div>
      </Card>
    );
  }

  const hasActiveFilters =
    search.trim().length > 0 ||
    categoryFilter !== "all" ||
    payerFilter !== "all";

  return (
    <div className="space-y-5">
      {/* Group Header */}
      <header className="space-y-4">
        <div className="space-y-2">
          {currentUser && (
            <button
              type="button"
              onClick={() => setActiveNav("dashboard", null)}
              className="inline-flex items-center gap-1.5 rounded-md px-1 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer min-h-[36px] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="arrow_back" size={16} />
              <span>All Groups</span>
            </button>
          )}

          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-light-surface-card border border-warm-stone flex items-center justify-center shrink-0">
              <Icon
                name={getGroupIconName(activeGroup.category)}
                size={22}
                className="text-light-on-surface"
              />
            </div>

            <div className="min-w-0">
              <h1 className="text-headline-lg font-bold text-light-on-surface truncate">
                {activeGroup.name}
              </h1>
              <p className="text-body-sm text-light-on-surface-muted mt-0.5">
                {activeGroup.memberIds.length}{" "}
                {activeGroup.memberIds.length === 1 ? "member" : "members"} ·{" "}
                <span className="whitespace-nowrap">
                  Total spend{" "}
                  <span className="tabular-mono font-semibold text-light-on-surface">
                    {formatINR(totalSpend)}
                  </span>
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onShareGroup(activeGroup.id)}
            className="px-3 sm:px-3.5 gap-1.5 sm:gap-2"
          >
            <Icon name="group" size={15} />
            <span>Share &amp; Members ({activeGroup.memberIds.length})</span>
          </Button>

          <button
            type="button"
            role="switch"
            aria-checked={simplifyDebts}
            onClick={toggleSimplifyDebts}
            className="min-h-[48px] md:min-h-[40px] px-3 sm:px-3.5 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface inline-flex items-center gap-1.5 sm:gap-2 hover:bg-light-surface-subtle transition-colors cursor-pointer active:scale-[0.98] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <Icon
              name="tune"
              size={15}
              className={
                simplifyDebts ? "text-light-success" : "text-light-on-surface-muted"
              }
            />
            <span>Simplify</span>
            <span
              aria-hidden="true"
              className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center justify-start ${
                simplifyDebts ? "bg-obsidian" : "bg-warm-stone"
              }`}
            >
              <motion.span
                initial={false}
                animate={{ x: simplifyDebts ? 12 : 0 }}
                transition={SNAPPY_SPRING}
                className="w-3 h-3 rounded-full bg-on-obsidian"
              />
            </span>
          </button>
        </div>
      </header>

      {/* Group Access / Invite / Error Banners */}
      {!hasWriteAccess && !hasGroupSecret && (
        <Card variant="subtle" padding="sm" className="flex items-start gap-2.5">
          <Icon
            name="lock"
            size={16}
            className="text-light-on-surface-muted shrink-0 mt-0.5"
          />
          <p className="text-body-sm text-light-on-surface-muted">
            {currentUserId && activeGroup.memberIds.includes(currentUserId)
              ? "View-only on this device. Approve this sign-in on your other device, or scan a pairing QR from your other device to add expenses."
              : "View-only mode. Ask a group member for the invite link to join or add expenses."}
          </p>
        </Card>
      )}

      {hasGroupSecret && !hasWriteAccess && (
        <Card
          variant="elevated"
          padding="md"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-body-sm text-light-on-surface">
            Join <strong className="font-semibold">{activeGroup.name}</strong>{" "}
            to add expenses and track your balance.
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => onJoinGroup(activeGroup.id)}
          >
            Join Group
          </Button>
        </Card>
      )}

      {groupErrors[activeGroup.id] && (
        <Card
          variant="coral"
          padding="sm"
          role="alert"
          className="flex items-start gap-2.5"
        >
          <Icon name="warning" size={16} className="shrink-0 mt-0.5" />
          <p className="text-body-sm font-medium">
            {groupErrors[activeGroup.id]}
          </p>
        </Card>
      )}

      {/* Mobile Segmented Tabs (Expenses vs Balances & Settle) */}
      <div
        role="tablist"
        aria-label="Group view sections"
        className="md:hidden grid grid-cols-2 gap-1 p-1 rounded-full bg-light-surface-subtle border border-warm-stone"
      >
        {(
          [
            { id: "expenses", label: "Expenses" },
            { id: "balances", label: "Balances & Settle" },
          ] as const
        ).map((tab) => {
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileTab(tab.id)}
              className={`min-h-[48px] rounded-full text-label-sm font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                active
                  ? "bg-obsidian text-on-obsidian"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Mobile Balances & Settle Panel */}
      {mobileTab === "balances" && (
        <div className="md:hidden">
          <NetPositionAndSettlementsPanel
            groups={groups}
            people={people}
            expenses={expenses}
            settlements={settlements}
            onSettleEdge={onSettleEdge}
            onJoinGroup={onJoinGroup}
            showSettlementsList
          />
        </div>
      )}

      {/* Expenses Ledger & Settlements History (Always visible on desktop; visible on mobile when Expenses tab active) */}
      <div
        className={
          mobileTab === "balances" ? "hidden md:block space-y-5" : "space-y-5"
        }
      >
        {/* Search + Category Pills + Payer Filter */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Icon
                name="search"
                size={17}
                className="text-light-on-surface-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={`Search expenses in ${activeGroup.name}`}
                placeholder={`Search expenses in ${activeGroup.name}...`}
                className="min-h-[48px] md:min-h-[40px] w-full rounded-full bg-light-surface-card border border-warm-stone pl-10 pr-4 text-body-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
              />
            </div>

            <SelectDropdown
              ariaLabel="Filter by payer"
              variant="pill"
              value={payerFilter}
              onChange={setPayerFilter}
              className="w-full sm:w-auto shrink-0"
              options={[
                { value: "all", label: "All payers" },
                ...activeGroupMembers.map((member) => ({
                  value: member.id,
                  label:
                    member.id === currentUserId ? "Paid by You" : member.name,
                })),
              ]}
            />
          </div>

          {/* Category Filter Pills */}
          <div
            role="group"
            aria-label="Filter by category"
            className="min-w-0 w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-x-contain py-0.5"
          >
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              aria-pressed={categoryFilter === "all"}
              className={`min-h-[48px] md:min-h-[40px] px-3.5 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                categoryFilter === "all"
                  ? "bg-obsidian text-on-obsidian border border-transparent"
                  : "bg-light-surface-card border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              All
            </button>

            {(
              Object.entries(CATEGORY_META) as [
                ExpenseCategory,
                { label: string; iconName: IconName },
              ][]
            ).map(([key, meta]) => {
              const active = categoryFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategoryFilter(key)}
                  aria-pressed={active}
                  className={`min-h-[48px] md:min-h-[40px] px-3.5 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                    active
                      ? "bg-obsidian text-on-obsidian border border-transparent"
                      : "bg-light-surface-card border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface"
                  }`}
                >
                  <Icon name={meta.iconName} size={14} />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Expenses List */}
        <section aria-label="Group Expenses" className="space-y-3">
          {isLoading && filteredExpenses.length === 0 ? (
            <LedgerSkeletonRows count={4} />
          ) : filteredExpenses.length === 0 ? (
            <Card
              variant="elevated"
              padding="lg"
              className="py-12 text-center space-y-2.5"
            >
              <div className="w-11 h-11 rounded-xl bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
                <Icon name="receipt_long" size={20} />
              </div>
              <p className="text-title-md font-semibold text-light-on-surface">
                No expenses found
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
                    onClick={() => {
                      setSearch("");
                      setCategoryFilter("all");
                      setPayerFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredExpenses.map((expense, idx) => (
                <ExpenseRow
                  key={expense.id}
                  index={idx}
                  expense={expense}
                  people={people}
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
                  onEdit={onEditExpense}
                  onDelete={handleDeleteExpense}
                />
              ))}
            </div>
          )}

          {hasMoreExpensesByGroup[activeGroup.id] && (
            <div className="flex justify-center pt-1">
              <Button
                variant="secondary"
                size="sm"
                loading={loadingOlderGroupId === activeGroup.id}
                loadingText="Loading older expenses..."
                onClick={() => void onLoadOlderExpenses(activeGroup.id)}
              >
                Load older expenses
              </Button>
            </div>
          )}
        </section>

        {/* Recorded Settlements Section */}
        {groupSettlements.length > 0 && (
          <section aria-label="Recorded Settlements" className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-title-md font-semibold text-light-on-surface">
                Recorded Settlements
              </h2>
              <span className="text-mono-sm text-light-on-surface-muted tabular-mono">
                {groupSettlements.length} shown
              </span>
            </div>

            <Card
              variant="elevated"
              padding="none"
              className="divide-y divide-warm-stone overflow-hidden"
            >
              {groupSettlements.map((s) => {
                const fromName =
                  s.from === currentUserId
                    ? "You"
                    : personById(s.from)?.name.split(" ")[0] ?? "?";
                const toName =
                  s.to === currentUserId
                    ? "You"
                    : personById(s.to)?.name.split(" ")[0] ?? "?";
                const isPending = s.id.startsWith("offline_");
                const allowVoid = canVoidSettlement(s);

                return (
                  <div
                    key={s.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0 basis-[clamp(11rem,55vw,16rem)]">
                      <div className="w-9 h-9 rounded-lg bg-emerald-tint flex items-center justify-center shrink-0">
                        <Icon
                          name="check_circle"
                          size={18}
                          className="text-emerald"
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-body-sm text-light-on-surface truncate">
                            <span className="font-semibold">{fromName}</span>{" "}
                            settled with{" "}
                            <span className="font-semibold">{toName}</span>
                          </p>
                          {isPending && (
                            <Badge variant="amber" dot size="sm">
                              Pending sync
                            </Badge>
                          )}
                        </div>
                        <p className="text-label-sm text-light-on-surface-muted truncate mt-0.5">
                          <span className="tabular-mono">
                            {formatShortDate(s.date)}
                          </span>
                          {s.note ? ` · ${s.note}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      <CurrencyText
                        amount={s.amount}
                        className="text-mono-md font-semibold text-light-success"
                      />

                      {allowVoid && (
                        <ConfirmAction
                          idleLabel={
                            <>
                              <Icon name="delete" size={13} />
                              <span>Void</span>
                            </>
                          }
                          confirmLabel="Confirm Void"
                          cancelLabel="Cancel"
                          variant="danger"
                          busy={voidingId === s.id}
                          busyLabel="Voiding..."
                          ariaLabel={`Void settlement from ${fromName} to ${toName}`}
                          onConfirm={() =>
                            handleVoidSettlement(activeGroup.id, s.id)
                          }
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </Card>
          </section>
        )}
      </div>
    </div>
  );
}
