import { useCallback, useMemo } from "react";
import {
  computeGroupBalancesWithKitty,
  computeMemberSpend,
  fromPaise,
} from "@/core/ledger";
import { readGuestSecret } from "@/core/storageConstants";
import { isTokenForUser, useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  Group,
  Person,
  RecurringTemplate,
  Settlement,
} from "@/core/types";
import type { ExpenseFormPrefill } from "@/hooks/useExpenseForm";
import { AttentionCard } from "@/features/attention/AttentionCard";
import { flaggedForMe } from "@/features/attention/attentionItems";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";
import { ExpensesSection } from "@/features/group/groupLedger/ExpensesSection";
import { GroupBanners } from "@/features/group/groupLedger/GroupBanners";
import { GroupHeader } from "@/features/group/groupLedger/GroupHeader";
import { SpendShare } from "@/features/group/groupLedger/SpendShare";
import { KittyPoolCard } from "@/features/group/groupLedger/KittyPoolCard";
import { LedgerFilters } from "@/features/group/groupLedger/LedgerFilters";
import { MobileTabs } from "@/features/group/groupLedger/MobileTabs";
import { NoGroupState } from "@/features/group/groupLedger/NoGroupState";
import { RecurringTemplatesSection } from "@/features/group/groupLedger/RecurringTemplatesSection";
import { SettlementsSection } from "@/features/group/groupLedger/SettlementsSection";
import { useLedgerExport } from "@/features/group/groupLedger/useLedgerExport";
import { useLedgerFilters } from "@/features/group/groupLedger/useLedgerFilters";
import { useLedgerNavState } from "@/features/group/groupLedger/useLedgerNavState";
import { useRecentlySyncedExpenses } from "@/features/group/groupLedger/useRecentlySyncedExpenses";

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
  onInspectExpense: (expense: Expense) => void;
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
  onInspectExpense,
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
  const { currentUser, tokens, activeGroupId } = useAppStore();

  const currentUserId = currentUser?.id ?? "";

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

  const { mobileTab, setMobileTab, expandedId, setExpandedId } =
    useLedgerNavState(
      activeGroupId,
      activeGroup,
      groupExpenses,
      focusedExpenseId,
      onClearFocusedExpense
    );
  const recentlySyncedIds = useRecentlySyncedExpenses(
    activeGroupId,
    activeGroup,
    groupExpenses
  );
  const { filters, filteredExpenses, hasActiveFilters, clearFilters } =
    useLedgerFilters(activeGroupId, groupExpenses, personById);
  const exporter = useLedgerExport({
    activeGroup,
    people,
    expenses,
    settlements,
    currentUserId,
    hasMoreExpensesByGroup,
    hasMoreSettlementsByGroup,
  });

  // Pending/rejected expenses don't count until every named payer confirms.
  const totalSpend = useMemo(
    () => fromPaise(computeMemberSpend(groupExpenses).totalPaise),
    [groupExpenses]
  );

  // Same figure as the dashboard card. Members only: others have no balance.
  const myBalance = activeGroup?.memberIds.includes(currentUserId)
    ? computeGroupBalancesWithKitty(
        activeGroup,
        groupExpenses,
        settlements.filter((s) => s.groupId === activeGroup.id)
      ).balances[currentUserId] ?? 0
    : undefined;

  if (!activeGroup) {
    return (
      <NoGroupState
        isLoading={isLoading}
        noGroups={groups.length === 0}
        onNewGroup={onNewGroup}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Group Header */}
      <GroupHeader
        activeGroup={activeGroup}
        totalSpend={totalSpend}
        myBalance={myBalance}
        spendShare={
          <SpendShare
            expenses={groupExpenses}
            people={people}
            memberIds={activeGroup.memberIds}
            currentUserId={currentUserId}
            partial={Boolean(hasMoreExpensesByGroup?.[activeGroup.id])}
          />
        }
        hasWriteAccess={hasWriteAccess}
        isDirectGroup={isDirectGroup}
        exporter={exporter}
        onShareGroup={onShareGroup}
        onGroupSettings={onGroupSettings}
      />

      <GroupBanners
        activeGroup={activeGroup}
        currentUserId={currentUserId}
        hasWriteAccess={hasWriteAccess}
        hasGroupSecret={hasGroupSecret}
        isArchived={isArchived}
        groupError={groupErrors[activeGroup.id]}
        onJoinGroup={onJoinGroup}
      />

      <AttentionCard
        items={flaggedForMe(groupExpenses, currentUserId)}
        people={people}
        currentUserId={currentUserId}
        onReview={onInspectExpense}
      />

      {/* Mobile Segmented Tabs (Expenses vs Balances & settle) */}
      <MobileTabs mobileTab={mobileTab} onChange={setMobileTab} />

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
        <KittyPoolCard
          activeGroup={activeGroup}
          groupExpenses={groupExpenses}
          people={people}
          hasWriteAccess={hasWriteAccess}
          isArchived={isArchived}
          onPrefillExpense={onPrefillExpense}
        />

        <RecurringTemplatesSection
          activeGroup={activeGroup}
          currentUserId={currentUserId}
          templates={templates}
          hasWriteAccess={hasWriteAccess}
          isArchived={isArchived}
          isDirectGroup={isDirectGroup}
          onPrefillExpense={onPrefillExpense}
        />

        <LedgerFilters
          groupName={activeGroup.name}
          members={activeGroupMembers}
          currentUserId={currentUserId}
          filters={filters}
        />

        <ExpensesSection
          expenses={filteredExpenses}
          people={people}
          memberIds={activeGroup.memberIds}
          isLoading={isLoading}
          hasWriteAccess={hasWriteAccess}
          isArchived={isArchived}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={clearFilters}
          rowState={{ expandedId, setExpandedId, recentlySyncedIds }}
          paging={{
            hasMore: Boolean(hasMoreExpensesByGroup[activeGroup.id]),
            loadingOlder: loadingOlderGroupId === activeGroup.id,
            onLoadOlder: () => onLoadOlderExpenses(activeGroup.id),
          }}
          onNewExpense={onNewExpense}
          onEditExpense={onEditExpense}
          onInspectExpense={onInspectExpense}
        />

        <SettlementsSection
          activeGroup={activeGroup}
          settlements={settlements}
          people={people}
          hasWriteAccess={hasWriteAccess}
          isArchived={isArchived}
          hasMore={Boolean(hasMoreSettlementsByGroup[activeGroup.id])}
          loadingOlder={loadingOlderSettlementsGroupId === activeGroup.id}
          onLoadOlder={
            onLoadOlderSettlements
              ? () => onLoadOlderSettlements(activeGroup.id)
              : undefined
          }
        />
      </div>
    </div>
  );
}
