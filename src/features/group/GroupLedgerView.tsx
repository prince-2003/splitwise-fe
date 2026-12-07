import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { CATEGORY_META } from "@/core/categories";
import { exportGroupCsv, printGroupLedger } from "@/core/exportLedger";
import {
  computeKittyRemainingPaise,
  formatINR,
  formatShortDate,
  fromPaise,
  isActiveExpense,
  isRecurringTemplateDue,
  settlementStatusOf,
  toPaise,
} from "@/core/ledger";
import { readGuestSecret } from "@/core/storageConstants";
import { isTokenForUser, useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  ExpenseCategory,
  Group,
  Person,
  RecurringTemplate,
  Settlement,
} from "@/core/types";
import type { ExpenseFormPrefill } from "@/hooks/useExpenseForm";
import { ExpenseRow } from "@/features/group/ExpenseRow";
import { NetPositionAndSettlementsPanel } from "@/features/shell/RightInspector";
import {
  PendingSettlementActions,
  SettlementStatusBadge,
} from "@/features/settlements/PendingSettlements";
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
  hasMoreSettlementsByGroup?: Record<string, boolean>;
  loadingOlderSettlementsGroupId?: string | null;
  isLoading: boolean;
  onLoadOlderExpenses: (groupId: string) => Promise<void>;
  onLoadOlderSettlements?: (groupId: string) => Promise<void>;
  onNewExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onNewGroup: () => void;
  onAddMemberToGroup: (groupId: string) => void;
  onShareGroup: (groupId: string) => void;
  onViewMembers: (groupId: string) => void;
  onGroupSettings?: (groupId: string) => void;
  onJoinGroup: (groupId: string) => void;
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  templates?: RecurringTemplate[];
  onPrefillExpense?: (prefill: ExpenseFormPrefill) => void;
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
  hasMoreSettlementsByGroup = {},
  loadingOlderSettlementsGroupId = null,
  isLoading,
  onLoadOlderExpenses,
  onLoadOlderSettlements,
  onEditExpense,
  onNewExpense,
  onNewGroup,
  onShareGroup,
  onGroupSettings,
  onJoinGroup,
  onSettleEdge,
  templates = [],
  onPrefillExpense,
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
    postRecurringTemplate,
    updateGroupTemplate,
    deleteGroupTemplate,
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
  const [showAllSettlements, setShowAllSettlements] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [postingTemplateId, setPostingTemplateId] = useState<string | null>(null);
  const [skippingTemplateId, setSkippingTemplateId] = useState<string | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [togglingTemplateId, setTogglingTemplateId] = useState<string | null>(null);
  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);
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
    setShowAllSettlements(false);
    setTemplatesOpen(false);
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
  const isArchived = Boolean(activeGroup?.archivedAt);
  const isDirectGroup = Boolean(
    activeGroup &&
      (activeGroup.isDirect ??
        (activeGroup.category === "default" &&
          activeGroup.memberIds.length === 2))
  );
  const hasGroupSecret = Boolean(
    activeGroup &&
      (activeGroupTokens?.groupSecret || readGuestSecret(activeGroup.id))
  );
  const canAddExpenseInActiveGroup = hasWriteAccess && !isArchived;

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

  const groupTemplates = useMemo(() => {
    if (!activeGroup || !hasWriteAccess || isArchived || isDirectGroup) {
      return [];
    }
    return templates.filter((t) => t.groupId === activeGroup.id);
  }, [activeGroup, hasWriteAccess, isArchived, isDirectGroup, templates]);

  const dueTemplates = useMemo(
    () => groupTemplates.filter((t) => isRecurringTemplateDue(t)),
    [groupTemplates]
  );

  const kittyRemainingPaise = useMemo(() => {
    if (!activeGroup?.kittyEnabled) return 0;
    return computeKittyRemainingPaise(groupExpenses);
  }, [activeGroup?.kittyEnabled, groupExpenses]);
  const kittyRemaining = kittyRemainingPaise / 100;
  // The server only accepts kitty writes once an explicit holder is chosen (no owner fallback).
  const kittyHolderId = activeGroup?.kittyHolder || "";
  const isKittyHolder = Boolean(kittyHolderId) && kittyHolderId === currentUserId;
  const kittyHolderName = !kittyHolderId
    ? "no one yet"
    : isKittyHolder
      ? "You"
      : personById(kittyHolderId)?.name.split(" ")[0] ?? "Member";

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

  // Pending/rejected expenses don't count until every named payer confirms.
  const totalSpend = useMemo(
    () =>
      fromPaise(
        groupExpenses
          .filter(isActiveExpense)
          .reduce((sum, e) => sum + toPaise(e.amount), 0)
      ),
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

  const allGroupSettlements = useMemo(() => {
    if (!activeGroup) return [];
    return settlements.filter((s) => s.groupId === activeGroup.id);
  }, [settlements, activeGroup]);

  const groupSettlements = useMemo(() => {
    if (showAllSettlements) return allGroupSettlements;
    return allGroupSettlements.slice(0, 10);
  }, [allGroupSettlements, showAllSettlements]);

  const canVoidSettlement = useCallback(
    (s: Settlement) => {
      if (!currentUserId || s.id.startsWith("offline_")) return false;
      // Only confirmed settlements are voided; pending ones are confirmed/rejected/cancelled.
      if (settlementStatusOf(s) !== "confirmed") return false;
      if (!activeGroup || !hasWriteAccess || isArchived) return false;
      const ownerId = activeGroup.owner || activeGroup.memberIds[0];
      return (
        s.from === currentUserId ||
        s.to === currentUserId ||
        ownerId === currentUserId
      );
    },
    [currentUserId, activeGroup, hasWriteAccess, isArchived]
  );

  const handleExportCsv = async () => {
    if (!activeGroup || exportingCsv) return;
    setExportingCsv(true);
    try {
      await exportGroupCsv({
        group: activeGroup,
        people,
        expenses,
        settlements,
        currentUserId,
        hasMoreExpenses: Boolean(hasMoreExpensesByGroup[activeGroup.id]),
        hasMoreSettlements: Boolean(hasMoreSettlementsByGroup[activeGroup.id]),
      });
      pushToast("CSV exported", "success");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not export CSV",
        "error"
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handlePrintPdf = async () => {
    if (!activeGroup || preparingPrint) return;
    setPreparingPrint(true);
    try {
      await printGroupLedger(
        activeGroup.id,
        Boolean(hasMoreExpensesByGroup[activeGroup.id]),
        Boolean(hasMoreSettlementsByGroup[activeGroup.id])
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not prepare print view",
        "error"
      );
    } finally {
      setPreparingPrint(false);
    }
  };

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

  const handlePostTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || postingTemplateId || skippingTemplateId) return;
    setPostingTemplateId(template.id);
    try {
      await postRecurringTemplate(activeGroup.id, template);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not post recurring expense",
        "error"
      );
    } finally {
      setPostingTemplateId(null);
    }
  };

  const handleSkipTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || postingTemplateId || skippingTemplateId) return;
    setSkippingTemplateId(template.id);
    try {
      await updateGroupTemplate(activeGroup.id, template.id, "advance");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not skip template",
        "error"
      );
    } finally {
      setSkippingTemplateId(null);
    }
  };

  const handleTogglePauseTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || togglingTemplateId || deletingTemplateId) return;
    setTogglingTemplateId(template.id);
    try {
      await updateGroupTemplate(
        activeGroup.id,
        template.id,
        template.paused ? "resume" : "pause"
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update template",
        "error"
      );
    } finally {
      setTogglingTemplateId(null);
    }
  };

  const handleDeleteTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || togglingTemplateId || deletingTemplateId) return;
    setDeletingTemplateId(template.id);
    try {
      await deleteGroupTemplate(activeGroup.id, template.id);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not delete template",
        "error"
      );
    } finally {
      setDeletingTemplateId(null);
    }
  };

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
              <span>All groups</span>
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onNewGroup}>
            <Icon name="add" size={16} />
            <span>Create group</span>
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
              className="inline-flex items-center gap-1.5 rounded-md px-1 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer min-h-[44px] md:min-h-[36px] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="arrow_back" size={16} />
              <span>All groups</span>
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
        <div className="no-print flex flex-wrap items-center gap-2">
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
                simplifyDebts ? "bg-obsidian" : "bg-light-on-surface-muted"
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

          {!isDirectGroup && hasWriteAccess && onGroupSettings && (
            <Button
              variant="secondary"
              size="sm"
              aria-label="Group settings"
              onClick={() => onGroupSettings(activeGroup.id)}
              className="px-3"
            >
              <Icon name="settings" size={15} />
              <span className="hidden sm:inline">Settings</span>
            </Button>
          )}

          {hasWriteAccess && (
            <>
              <Button
                variant="secondary"
                size="sm"
                loading={exportingCsv}
                loadingText="Exporting..."
                onClick={() => void handleExportCsv()}
                className="px-3 gap-1.5"
              >
                <Icon name="download" size={15} />
                <span>Export CSV</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                loading={preparingPrint}
                loadingText="Preparing..."
                onClick={() => void handlePrintPdf()}
                className="px-3 gap-1.5"
              >
                <Icon name="print" size={15} />
                <span>Print / Save PDF</span>
              </Button>
            </>
          )}
        </div>
      </header>

      {/* Archived Read-Only Banner */}
      {isArchived && (
        <Card variant="subtle" padding="sm" className="flex items-center gap-2.5">
          <Icon
            name="archive"
            size={16}
            className="text-light-on-surface-muted shrink-0"
          />
          <p className="text-body-sm font-medium text-light-on-surface-muted">
            This group is archived — read-only
          </p>
        </Card>
      )}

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

      {/* Mobile Segmented Tabs (Expenses vs Balances & settle) */}
      <div
        role="group"
        aria-label="Group view sections"
        className="md:hidden grid grid-cols-2 gap-1 p-1 rounded-full bg-light-surface-subtle border border-warm-stone"
      >
        {(
          [
            { id: "expenses", label: "Expenses" },
            { id: "balances", label: "Balances & settle" },
          ] as const
        ).map((tab) => {
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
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

      {/* Mobile Balances & settle Panel */}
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
        {/* Trip Kitty Pool Card */}
        {activeGroup.kittyEnabled && (
          <Card
            variant="elevated"
            padding="md"
            className="p-3.5 sm:p-4 space-y-3"
            aria-label="Trip Kitty Pool"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-tint text-on-emerald-tint flex items-center justify-center shrink-0">
                  <Icon name="account_balance_wallet" size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-title-md font-semibold text-light-on-surface">
                    Trip Kitty Pool
                  </h2>
                  <p className="text-body-sm text-light-on-surface-muted truncate">
                    Held by {kittyHolderName}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="block text-label-sm text-light-on-surface-muted">
                  Remaining Pool
                </span>
                <span
                  className={`tabular-mono text-mono-md font-bold ${
                    kittyRemainingPaise > 0
                      ? "text-light-success"
                      : kittyRemainingPaise < 0
                        ? "text-light-error"
                        : "text-light-on-surface"
                  }`}
                >
                  {formatINR(kittyRemaining)}
                </span>
              </div>
            </div>

            {hasWriteAccess && !isArchived && onPrefillExpense && !kittyHolderId && (
              <p className="pt-2 border-t border-warm-stone text-body-sm text-light-on-surface-muted">
                No kitty holder yet — the group owner can choose one in group settings before
                anyone tops up or spends from the kitty.
              </p>
            )}

            {hasWriteAccess && !isArchived && onPrefillExpense && kittyHolderId && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-warm-stone">
                {!isKittyHolder ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onPrefillExpense({
                        key: `kitty-topup-${activeGroup.id}-${Date.now()}`,
                        groupId: activeGroup.id,
                        title: "Kitty Contribution",
                        paidBy: currentUserId,
                        category: "other",
                        kind: "kitty_topup",
                        split100ToPersonId: kittyHolderId,
                      })
                    }
                    className="!min-h-[44px] md:!min-h-[36px] !px-3"
                  >
                    Top up Kitty
                  </Button>
                ) : (
                  <p className="text-body-sm text-light-on-surface-muted basis-full sm:basis-auto">
                    Members top up by sending you money; you pay and refund from the pool.
                  </p>
                )}

                {isKittyHolder && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      onPrefillExpense({
                        key: `kitty-spend-${activeGroup.id}-${Date.now()}`,
                        groupId: activeGroup.id,
                        title: "",
                        paidBy: kittyHolderId,
                        source: "kitty",
                      })
                    }
                    className="!min-h-[44px] md:!min-h-[36px] !px-3"
                  >
                    Pay from Kitty
                  </Button>
                )}

                {isKittyHolder && kittyRemainingPaise > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onPrefillExpense({
                        key: `kitty-closeout-${activeGroup.id}-${Date.now()}`,
                        groupId: activeGroup.id,
                        title: "Kitty Closeout Refund",
                        amount: kittyRemaining,
                        paidBy: kittyHolderId,
                        category: "other",
                        kind: "kitty_refund",
                      })
                    }
                    className="!min-h-[44px] md:!min-h-[36px] !px-3 ml-auto"
                  >
                    Refund Kitty ({formatINR(kittyRemaining)})
                  </Button>
                )}
              </div>
            )}
          </Card>
        )}

        {/* Due Recurring Review Banner */}
        {dueTemplates.length > 0 && (
          <section aria-label="Due recurring expenses" className="space-y-2">
            {dueTemplates.map((tpl) => {
              const busy =
                postingTemplateId === tpl.id || skippingTemplateId === tpl.id;
              return (
                <Card
                  key={tpl.id}
                  variant="subtle"
                  padding="md"
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-warm-stone"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-light-surface-card border border-warm-stone flex items-center justify-center shrink-0 text-light-on-surface">
                      <Icon name="repeat" size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-body-sm font-semibold text-light-on-surface truncate">
                          {tpl.title}
                        </p>
                        <Badge variant="neutral" size="sm">
                          {tpl.cadence === "weekly" ? "Due weekly" : "Due monthly"}
                        </Badge>
                      </div>
                      <p className="text-caption text-light-on-surface-muted">
                        {tpl.cadence === "weekly"
                          ? "Weekly"
                          : `Monthly on day ${tpl.dayOfMonth}`}{" "}
                        •{" "}
                        <span className="tabular-mono font-semibold text-light-on-surface">
                          {formatINR(tpl.amount)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 ml-auto">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      loading={postingTemplateId === tpl.id}
                      loadingText="Posting..."
                      onClick={() => void handlePostTemplate(tpl)}
                      className="!min-h-[44px] md:!min-h-[34px] !px-3"
                    >
                      Post {formatINR(tpl.amount)}
                    </Button>
                    {onPrefillExpense && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          onPrefillExpense({
                            key: `tpl-${tpl.id}`,
                            groupId: activeGroup.id,
                            title: tpl.title,
                            amount: tpl.amount,
                            paidBy: tpl.paidBy || currentUserId,
                            category: tpl.category,
                            notes: tpl.notes,
                            splitMethod: tpl.splitMethod,
                            splits: tpl.splits,
                            templateIdToAdvance: tpl.id,
                          })
                        }
                        className="!min-h-[44px] md:!min-h-[34px] !px-3"
                      >
                        Edit &amp; Post
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      loading={skippingTemplateId === tpl.id}
                      loadingText="Skipping..."
                      onClick={() => void handleSkipTemplate(tpl)}
                      className="!min-h-[44px] md:!min-h-[34px] !px-2.5"
                    >
                      Skip
                    </Button>
                  </div>
                </Card>
              );
            })}
          </section>
        )}

        {/* Collapsible Recurring Templates Management */}
        {groupTemplates.length > 0 && (
          <div className="space-y-2">
            <button
              type="button"
              aria-expanded={templatesOpen}
              onClick={() => setTemplatesOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer px-0.5"
            >
              <Icon name="repeat" size={14} />
              <span>Recurring templates ({groupTemplates.length})</span>
              <Icon
                name={templatesOpen ? "expand_less" : "expand_more"}
                size={14}
              />
            </button>

            {templatesOpen && (
              <Card
                variant="elevated"
                padding="none"
                className="divide-y divide-warm-stone overflow-hidden"
              >
                {groupTemplates.map((tpl) => {
                  const ownerId = activeGroup.owner || activeGroup.memberIds[0];
                  const canManage =
                    !tpl.createdBy ||
                    tpl.createdBy === currentUserId ||
                    ownerId === currentUserId;
                  const rowBusy =
                    togglingTemplateId === tpl.id ||
                    deletingTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className="p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-body-sm font-semibold text-light-on-surface truncate">
                            {tpl.title}
                          </span>
                          <Badge
                            variant={tpl.paused ? "neutral" : "emerald"}
                            size="sm"
                          >
                            {tpl.paused ? "Paused" : "Active"}
                          </Badge>
                        </div>
                        <p className="text-caption text-light-on-surface-muted">
                          {tpl.cadence === "weekly"
                            ? "Weekly"
                            : `Monthly (Day ${tpl.dayOfMonth})`}{" "}
                          · Next: {formatShortDate(tpl.nextDueDate)} ·{" "}
                          <span className="tabular-mono font-semibold text-light-on-surface">
                            {formatINR(tpl.amount)}
                          </span>
                        </p>
                      </div>

                      {canManage && (
                        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={rowBusy}
                            loading={togglingTemplateId === tpl.id}
                            loadingText="Updating..."
                            onClick={() => void handleTogglePauseTemplate(tpl)}
                            className="!min-h-[44px] md:!min-h-[32px] !px-2.5"
                          >
                            {tpl.paused ? "Resume" : "Pause"}
                          </Button>
                          <ConfirmAction
                            compact
                            idleLabel="Delete"
                            confirmLabel="Confirm"
                            cancelLabel="Cancel"
                            variant="danger"
                            busy={deletingTemplateId === tpl.id}
                            busyLabel="Deleting..."
                            ariaLabel={`Delete ${tpl.title} template`}
                            onConfirm={() => handleDeleteTemplate(tpl)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </Card>
            )}
          </div>
        )}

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
                className="min-h-[48px] md:min-h-[40px] w-full rounded-full bg-light-surface-card border border-light-outline-input pl-10 pr-4 text-body-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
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
        <section aria-label="Group expenses" className="space-y-3">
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
                  isArchived={isArchived}
                  onEdit={onEditExpense}
                  onDelete={handleDeleteExpense}
                />
              ))}
            </div>
          )}

          {hasMoreExpensesByGroup[activeGroup.id] && (
            <div className="no-print flex justify-center pt-1">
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

        {/* Recorded settlements Section */}
        {allGroupSettlements.length > 0 && (
          <section aria-label="Recorded settlements" className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="text-title-md font-semibold text-light-on-surface">
                Recorded settlements
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-mono-sm text-light-on-surface-muted tabular-mono">
                  {groupSettlements.length} of {allGroupSettlements.length} shown
                </span>
                {allGroupSettlements.length > 10 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSettlements((prev) => !prev)}
                    className="no-print text-label-sm font-semibold text-light-on-surface hover:underline cursor-pointer"
                  >
                    {showAllSettlements
                      ? "Show fewer"
                      : `Show all (${allGroupSettlements.length})`}
                  </button>
                )}
              </div>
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
                const stlStatus = settlementStatusOf(s);
                const isApplied = stlStatus === "confirmed";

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
                          className="text-light-success"
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-body-sm text-light-on-surface truncate">
                            <span className="font-semibold">{fromName}</span>{" "}
                            {isApplied ? "settled with" : "paid"}{" "}
                            <span className="font-semibold">{toName}</span>
                          </p>
                          {!isPending && <SettlementStatusBadge settlement={s} />}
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
                        className={`text-mono-md font-semibold ${
                          isApplied
                            ? "text-light-success"
                            : stlStatus === "pending"
                              ? "text-light-on-surface"
                              : "text-light-on-surface-muted line-through"
                        }`}
                      />

                      <PendingSettlementActions
                        settlement={s}
                        counterpartyName={
                          s.to === currentUserId ? fromName : toName
                        }
                        archived={isArchived}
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
                            handleVoidSettlement(activeGroup.id, s.id)
                          }
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </Card>

            {hasMoreSettlementsByGroup[activeGroup.id] && onLoadOlderSettlements && (
              <div className="no-print flex justify-center pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={loadingOlderSettlementsGroupId === activeGroup.id}
                  loadingText="Loading older settlements..."
                  onClick={() => void onLoadOlderSettlements(activeGroup.id)}
                >
                  Load older settlements
                </Button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
