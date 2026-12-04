import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Search,
  ChevronDown,
  ChevronRight,
  Pencil,
  Trash2,
  Plus,
  UserPlus,
  Users,
  CheckCircle2,
  Receipt,
  SlidersHorizontal,
  Share2,
  Lock,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Home,
  Plane,
  Utensils,
  Folder,
} from "lucide-react";
import { isTokenForUser, useAppStore } from "@/utils/store";
import { useSplitrData } from "@/queries/useSplitrQueries";
import {
  computeGroupBalances,
  formatINR,
  formatShortDate,
  getUserImpactOnExpense,
} from "@/utils/ledger";
import { CATEGORY_META } from "@/utils/categories";
import { CategoryIcon } from "./CategoryIcon";
import type { Expense, ExpenseCategory } from "@/types";

interface MainFeedProps {
  onNewExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onNewGroup: () => void;
  onAddFriend: () => void;
  onSplitWithFriend: (friendId: string) => void;
  onAddMemberToGroup: (groupId: string) => void;
  onOpenIdentity: () => void;
  onJoinGroup: (groupId: string) => void;
  onShareGroup: (groupId: string) => void;
  onViewMembers: (groupId: string) => void;
}

export function MainFeed({
  onNewExpense,
  onEditExpense,
  onNewGroup,
  onAddFriend,
  onSplitWithFriend,
  onAddMemberToGroup,
  onOpenIdentity,
  onJoinGroup,
  onShareGroup,
  onViewMembers,
}: MainFeedProps) {
  const {
    currentUser,
    tokens,
    pendingQueue,
    activeNav,
    activeGroupId,
    simplifyDebts,
    approvalStatus,
    setActiveNav,
    toggleSimplifyDebts,
    deleteExpense,
    voidSettlement,
    unlockWithLinkUrl,
    pushToast,
  } = useAppStore();

  const {
    people,
    groups,
    expenses,
    settlements,
    groupErrors,
    hasMoreExpensesByGroup,
    loadingOlderGroupId,
    loadOlderExpenses,
    isLoading,
  } = useSplitrData();

  const currentUserId = currentUser?.id ?? "";

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "all">("all");
  const [payerFilter, setPayerFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "unsettled" | "settled">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [pastedLink, setPastedLink] = useState("");
  const [unlockingLink, setUnlockingLink] = useState(false);

  // Reset filters when switching between groups or views
  useEffect(() => {
    setSearch("");
    setCategoryFilter("all");
    setPayerFilter("all");
    setStatusFilter("all");
    setExpandedId(null);
    setConfirmDeleteId(null);
    setConfirmVoidId(null);
  }, [activeNav, activeGroupId]);

  const personById = useCallback(
    (id: string) => people.find((p) => p.id === id),
    [people]
  );
  const groupById = useCallback(
    (id: string) => groups.find((g) => g.id === id),
    [groups]
  );

  const accessibleGroups = useMemo(
    () => groups.filter((g) => isTokenForUser(tokens[g.id], currentUserId)),
    [groups, tokens, currentUserId]
  );
  const accessibleGroupIds = useMemo(
    () => new Set(accessibleGroups.map((g) => g.id)),
    [accessibleGroups]
  );
  const pendingExpenseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of pendingQueue) {
      if (q.type === "ADD_EXPENSE") ids.add(q.tempId);
      if (q.type === "UPDATE_EXPENSE") ids.add(q.expenseId);
    }
    return ids;
  }, [pendingQueue]);
  const hasUnverifiedDevice =
    !!currentUser && groups.length > 0 && accessibleGroups.length === 0;
  const activeGroup = activeNav === "group" && activeGroupId ? groupById(activeGroupId) : null;
  const activeGroupTokens = activeGroup && isTokenForUser(tokens[activeGroup.id], currentUserId)
    ? tokens[activeGroup.id]
    : undefined;
  const canAddExpenseInActiveGroup = !!(
    activeGroup &&
    isTokenForUser(tokens[activeGroup.id], currentUserId, true)
  );

  // Scope Payer dropdown strictly to members of the active group
  const activeGroupMembers = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.memberIds
      .map((id) => personById(id))
      .filter(Boolean) as typeof people;
  }, [activeGroup, personById]);

  const settledGroupMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const g of groups) {
      const bal = computeGroupBalances(
        g.memberIds,
        expenses.filter((e) => e.groupId === g.id),
        settlements.filter((s) => s.groupId === g.id)
      );
      map[g.id] = Object.values(bal).every((v) => Math.abs(v) < 0.01);
    }
    return map;
  }, [groups, expenses, settlements]);

  const canVoidSettlement = useCallback(
    (s: (typeof settlements)[0]) => {
      if (!currentUserId || s.id.startsWith("offline_")) return false;
      if (!isTokenForUser(tokens[s.groupId], currentUserId, true)) return false;
      const grp = groupById(s.groupId);
      const ownerId = grp?.owner || grp?.memberIds[0];
      return (
        s.from === currentUserId ||
        s.to === currentUserId ||
        ownerId === currentUserId
      );
    },
    [currentUserId, tokens, groupById]
  );

  const handleVoidSettlement = useCallback(
    async (groupId: string, settlementId: string) => {
      setVoidingId(settlementId);
      try {
        await voidSettlement(groupId, settlementId);
        setConfirmVoidId(null);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : "Could not void settlement",
          "error"
        );
        setConfirmVoidId(null);
      } finally {
        setVoidingId(null);
      }
    },
    [voidSettlement, pushToast]
  );

  const renderSettlementRow = (
    s: (typeof settlements)[0],
    showGroupName: boolean
  ) => {
    const fromName =
      s.from === currentUserId ? "You" : personById(s.from)?.name.split(" ")[0] ?? "?";
    const toName =
      s.to === currentUserId ? "You" : personById(s.to)?.name.split(" ")[0] ?? "?";
    const grp = showGroupName ? groupById(s.groupId) : undefined;
    const allowVoid = canVoidSettlement(s);
    const isConfirmingVoid = confirmVoidId === s.id;
    const isVoiding = voidingId === s.id;

    return (
      <div
        key={s.id}
        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-12 text-[11px] font-mono-nums text-[#71717A] flex-shrink-0">
            {formatShortDate(s.date)}
          </span>
          <div className="w-7 h-7 rounded-md bg-[#10B981]/10 border border-[#10B981]/25 flex items-center justify-center flex-shrink-0">
            <CheckCircle2 size={14} className="text-[#10B981]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-[13px] text-[#09090B] truncate">
                <span className="font-medium">{fromName}</span> settled with{" "}
                <span className="font-medium">{toName}</span>
              </p>
              {s.id.startsWith("offline_") && (
                <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-medium text-amber-800 flex-shrink-0">
                  Pending sync
                </span>
              )}
            </div>
            {(grp || s.note) && (
              <p className="text-[11px] text-[#52525B] truncate">
                {grp?.name}
                {grp && s.note ? " · " : ""}
                {s.note || ""}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-[13px] font-semibold font-mono-nums text-[#047857]">
            {formatINR(s.amount)}
          </span>
          {allowVoid &&
            (isConfirmingVoid ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isVoiding}
                  onClick={() => handleVoidSettlement(s.groupId, s.id)}
                  className="px-2 py-0.5 rounded bg-[#BE123C] text-white text-[10px] font-medium hover:bg-[#9F1239] disabled:opacity-50 cursor-pointer"
                >
                  {isVoiding ? "..." : "Confirm Void"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmVoidId(null)}
                  className="px-1.5 py-0.5 rounded border border-[#E4E4E7] text-[10px] text-[#52525B] hover:text-[#09090B] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmVoidId(s.id)}
                title="Void settlement"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E4E4E7] text-[10px] font-medium text-[#BE123C] hover:bg-[#FFF1F2] cursor-pointer"
              >
                <Trash2 size={10} />
                Void
              </button>
            ))}
        </div>
      </div>
    );
  };

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => {
        if (activeNav === "group" && activeGroupId && e.groupId !== activeGroupId) {
          return false;
        }
        if (categoryFilter !== "all" && e.category !== categoryFilter) return false;
        if (payerFilter !== "all" && e.paidBy !== payerFilter) return false;

        const isGroupSettled = settledGroupMap[e.groupId] ?? false;
        if (statusFilter === "settled" && !isGroupSettled) return false;
        if (statusFilter === "unsettled" && isGroupSettled) return false;

        if (search.trim()) {
          const q = search.toLowerCase();
          const payerName = personById(e.paidBy)?.name.toLowerCase() ?? "";
          const grpName = groupById(e.groupId)?.name.toLowerCase() ?? "";
          if (
            !e.title.toLowerCase().includes(q) &&
            !payerName.includes(q) &&
            !grpName.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [
    expenses,
    activeNav,
    activeGroupId,
    categoryFilter,
    payerFilter,
    statusFilter,
    search,
    settledGroupMap,
    personById,
    groupById,
  ]);

  // If user is not signed in and not viewing a shared group
  if (!currentUser && activeNav !== "group") {
    return (
      <div className="w-full flex-1 min-w-0">
        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl p-8 text-center space-y-4">
          <div className="w-10 h-10 rounded-lg bg-[#09090B] text-white flex items-center justify-center mx-auto font-bold">
            S
          </div>
          <div className="space-y-1">
            <h1 className="text-[18px] font-semibold text-[#09090B]">
              Connect to your Splitr workspace
            </h1>
            <p className="text-[13px] text-[#71717A] max-w-sm mx-auto">
              Enter your name and email to load your groups, expenses, and balances from the server.
            </p>
          </div>
          <button
            onClick={onOpenIdentity}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium hover:bg-[#18181B] cursor-pointer"
          >
            Enter Name &amp; Email
          </button>
        </div>
      </div>
    );
  }

  const viewTitle =
    activeNav === "group" && activeGroup
      ? activeGroup.name
      : activeNav === "activity"
      ? "Activity"
      : activeNav === "friends"
      ? "Friends"
      : "Dashboard";

  const viewSubtitle =
    activeNav === "group" && activeGroup
      ? `${activeGroup.memberIds.length} members · ${filteredExpenses.length} expenses`
      : activeNav === "activity"
      ? "Chronological ledger of expenses and settlements"
      : activeNav === "friends"
      ? "Net balances across all shared groups"
      : `All expenses across ${accessibleGroups.length} ${accessibleGroups.length === 1 ? "group" : "groups"}`;

  // ── FRIENDS VIEW ─────────────────────────────────────────────────────────────
  if (activeNav === "friends") {
    const friendBalances: Record<string, number> = {};
    for (const p of people) {
      if (p.id !== currentUserId) friendBalances[p.id] = 0;
    }

    for (const e of expenses) {
      if (!accessibleGroupIds.has(e.groupId)) continue;
      if (e.paidBy === currentUserId) {
        for (const s of e.splits) {
          if (s.personId !== currentUserId) {
            friendBalances[s.personId] = (friendBalances[s.personId] ?? 0) + s.share;
          }
        }
      } else {
        const mySplit = e.splits.find((s) => s.personId === currentUserId);
        if (mySplit) {
          friendBalances[e.paidBy] = (friendBalances[e.paidBy] ?? 0) - mySplit.share;
        }
      }
    }

    for (const st of settlements) {
      if (!accessibleGroupIds.has(st.groupId)) continue;
      if (st.from === currentUserId) {
        friendBalances[st.to] = (friendBalances[st.to] ?? 0) + st.amount;
      } else if (st.to === currentUserId) {
        friendBalances[st.from] = (friendBalances[st.from] ?? 0) - st.amount;
      }
    }

    const friends = people.filter((p) => p.id !== currentUserId);

    return (
      <div className="w-full flex-1 min-w-0 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E4E4E7]">
          <div>
            <h1 className="text-[18px] font-semibold tracking-tight text-[#09090B]">
              {viewTitle}
            </h1>
            <p className="text-[12px] text-[#71717A]">{viewSubtitle}</p>
          </div>
          <button
            onClick={onAddFriend}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <UserPlus size={14} /> Add Friend
          </button>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl divide-y divide-[#E4E4E7]">
          {friends.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[#71717A]">
              No other people found yet. Create a group or add a friend.
            </div>
          ) : (
            friends.map((f) => {
              const net = Math.round((friendBalances[f.id] ?? 0) * 100) / 100;
              return (
                <div
                  key={f.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center text-[12px] font-semibold text-[#09090B] flex-shrink-0">
                      {f.name[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#09090B] truncate">
                        {f.name}
                      </p>
                      <p className="text-[11px] text-[#71717A] truncate">
                        {f.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 flex-shrink-0">
                    <div className="text-right">
                      {net > 0.01 ? (
                        <span className="text-[13px] font-semibold font-mono-nums text-[#047857]">
                          owes you {formatINR(net)}
                        </span>
                      ) : net < -0.01 ? (
                        <span className="text-[13px] font-semibold font-mono-nums text-[#BE123C]">
                          you owe {formatINR(Math.abs(net))}
                        </span>
                      ) : (
                        <span className="text-[12px] text-[#52525B]">Settled</span>
                      )}
                    </div>
                    <button
                      onClick={() => onSplitWithFriend(f.id)}
                      className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[11px] font-medium text-[#09090B] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                    >
                      Split Expense
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ── ACTIVITY VIEW ────────────────────────────────────────────────────────────
  if (activeNav === "activity") {
    type ActivityItem =
      | { kind: "expense"; date: string; data: Expense }
      | { kind: "settlement"; date: string; data: (typeof settlements)[0] };

    const items: ActivityItem[] = [
      ...expenses
        .filter((e) => accessibleGroupIds.has(e.groupId))
        .map((e) => ({ kind: "expense" as const, date: e.date, data: e })),
      ...settlements
        .filter((s) => accessibleGroupIds.has(s.groupId))
        .map((s) => ({ kind: "settlement" as const, date: s.date, data: s })),
    ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    return (
      <div className="w-full flex-1 min-w-0 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#E4E4E7]">
          <div>
            <h1 className="text-[18px] font-semibold tracking-tight text-[#09090B]">
              {viewTitle}
            </h1>
            <p className="text-[12px] text-[#71717A]">{viewSubtitle}</p>
          </div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl divide-y divide-[#E4E4E7]">
          {items.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[#71717A]">
              No activity recorded yet.
            </div>
          ) : (
            items.map((item) => {
              if (item.kind === "settlement") {
                return renderSettlementRow(item.data, true);
              }

              const e = item.data;
              const impact = getUserImpactOnExpense(e, currentUserId);
              const payerName =
                e.paidBy === currentUserId ? "You" : personById(e.paidBy)?.name.split(" ")[0] ?? "?";
              const grp = groupById(e.groupId);
              const isPendingSync = e.id.startsWith("offline_") || pendingExpenseIds.has(e.id);

              return (
                <div
                  key={e.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-12 text-[11px] font-mono-nums text-[#52525B] flex-shrink-0">
                      {formatShortDate(e.date)}
                    </span>
                    <div className="w-7 h-7 rounded-md bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center flex-shrink-0">
                      <CategoryIcon category={e.category} size={14} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-[13px] font-medium text-[#09090B] truncate">
                          {e.title}
                        </p>
                        {isPendingSync && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-medium text-amber-800 flex-shrink-0">
                            Pending sync
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#52525B] truncate">
                        {grp?.name} · Paid by {payerName} ({formatINR(e.amount)})
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[13px] font-semibold font-mono-nums flex-shrink-0 ${
                      impact > 0.01
                        ? "text-[#047857]"
                        : impact < -0.01
                        ? "text-[#BE123C]"
                        : "text-[#52525B]"
                    }`}
                  >
                    {Math.abs(impact) < 0.01 ? "—" : formatINR(impact, true)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ── DASHBOARD: GROUPS OVERVIEW HUB ───────────────────────────────────────────
  if (activeNav === "dashboard") {
    const recentExpenses = expenses
      .filter((e) => accessibleGroupIds.has(e.groupId))
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .slice(0, 5);

    const getGroupIcon = (cat: string) => {
      const c = cat.toLowerCase();
      if (["trip", "travel", "vacation"].includes(c)) return Plane;
      if (["rent", "apartment", "house", "home"].includes(c)) return Home;
      if (["food", "restaurant", "groceries"].includes(c)) return Utensils;
      return Folder;
    };

    return (
      <div className="w-full flex-1 min-w-0 space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E4E4E7]">
          <div>
            <h1 className="text-[18px] font-semibold tracking-tight text-[#09090B]">
              Dashboard
            </h1>
            <p className="text-[12px] text-[#52525B]">
              {accessibleGroups.length} {accessibleGroups.length === 1 ? "group" : "groups"} · Select a group to view &amp; filter its ledger
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={simplifyDebts}
              onClick={toggleSimplifyDebts}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] font-medium text-[#09090B] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
            >
              <span className="text-[#52525B]">Simplify Debts</span>
              <span
                className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                  simplifyDebts ? "bg-[#09090B] justify-end" : "bg-[#E4E4E7] justify-start"
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white" />
              </span>
            </button>

            <button
              onClick={onNewGroup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] transition-colors cursor-pointer"
            >
              <Plus size={14} /> New Group
            </button>
          </div>
        </div>

        {/* Groups Grid */}
        {hasUnverifiedDevice ? (
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl py-10 px-4 text-center space-y-4">
            <div className="w-10 h-10 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center mx-auto text-[#71717A]">
              <Lock size={18} />
            </div>
            <div className="space-y-1">
              <p className="text-[14px] font-semibold text-[#09090B]">
                {approvalStatus === "no_device"
                  ? "Open your invite link to get started"
                  : "Device verification required"}
              </p>
              <p className="text-[12px] text-[#52525B] max-w-md mx-auto">
                {approvalStatus === "no_device"
                  ? "This is your first device for this account, so no verified device is available yet. Open or paste the group invite link from your group creator to unlock your groups."
                  : "Your existing groups stay locked until you approve this browser from a verified device or paste a Splitr invite or device link below."}
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setUnlockingLink(true);
                try {
                  await unlockWithLinkUrl(pastedLink);
                  setPastedLink("");
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : "Could not unlock with that link",
                    "error"
                  );
                } finally {
                  setUnlockingLink(false);
                }
              }}
              className="max-w-md mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <input
                type="text"
                value={pastedLink}
                onChange={(e) => setPastedLink(e.target.value)}
                placeholder="Paste your Splitr invite or device link"
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] text-[12px] text-[#09090B] placeholder:text-[#52525B] focus:outline-none focus:border-[#09090B]"
              />
              <button
                type="submit"
                disabled={unlockingLink || !pastedLink.trim()}
                className="px-4 py-2 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] disabled:opacity-50 cursor-pointer flex-shrink-0"
              >
                {unlockingLink ? "Unlocking..." : "Unlock"}
              </button>
            </form>

            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={onNewGroup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E4E4E7] bg-white text-[#09090B] text-[12px] font-medium hover:bg-[#FAFAFA] cursor-pointer"
              >
                <Plus size={14} /> Create New Group
              </button>
            </div>
          </div>
        ) : accessibleGroups.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl py-14 px-4 text-center space-y-3">
            <div className="w-10 h-10 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center mx-auto text-[#71717A]">
              <Receipt size={18} />
            </div>
            <p className="text-[13px] font-medium text-[#09090B]">
              No groups on your account yet
            </p>
            <p className="text-[12px] text-[#71717A] max-w-xs mx-auto">
              Create your first trip or flat group to start splitting expenses.
            </p>
            <button
              onClick={onNewGroup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] cursor-pointer"
            >
              <Plus size={14} /> Create Group
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {accessibleGroups.map((g) => {
              const gExp = expenses.filter((e) => e.groupId === g.id);
              const gSet = settlements.filter((s) => s.groupId === g.id);
              const bal = computeGroupBalances(g.memberIds, gExp, gSet);
              const net = currentUserId ? bal[currentUserId] ?? 0 : 0;
              const totalSpend = gExp.reduce((sum, e) => sum + e.amount, 0);
              const GIcon = getGroupIcon(g.category);
              const hasAccess = isTokenForUser(tokens[g.id], currentUserId, true);

              return (
                <button
                  type="button"
                  key={g.id}
                  onClick={() => setActiveNav("group", g.id)}
                  className="w-full text-left bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl p-4 hover:bg-[#FAFAFA] transition-colors cursor-pointer flex flex-col justify-between gap-4 min-w-0"
                >
                  <div className="flex items-start justify-between gap-3 w-full">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center flex-shrink-0">
                        <GIcon size={15} className="text-[#09090B]" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[14px] font-semibold text-[#09090B] truncate">
                          {g.name}
                        </h3>
                        <p className="text-[11px] text-[#52525B]">
                          {g.memberIds.length} {g.memberIds.length === 1 ? "member" : "members"} ·{" "}
                          <span className="capitalize">{g.category}</span>
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[13px] font-semibold font-mono-nums flex-shrink-0 ${
                        net > 0.01
                          ? "text-[#047857]"
                          : net < -0.01
                          ? "text-[#BE123C]"
                          : "text-[#52525B]"
                      }`}
                    >
                      {Math.abs(net) < 0.01 ? "Settled" : formatINR(net, true)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between w-full pt-3 border-t border-[#E4E4E7]/70 text-[11px] text-[#52525B]">
                    <span className="font-mono-nums">
                      {hasAccess ? `${gExp.length} expenses · ${formatINR(totalSpend)}` : "Invite link needed to view"}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#09090B]">
                      Open <ArrowRight size={12} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Recent Expenses Preview */}
        {recentExpenses.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#71717A]">
                Recent Expenses
              </h2>
              <button
                onClick={() => setActiveNav("activity")}
                className="text-[11px] font-medium text-[#09090B] hover:underline cursor-pointer"
              >
                View all activity
              </button>
            </div>

            <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl divide-y divide-[#E4E4E7]">
              {recentExpenses.map((e) => {
                const impact = currentUserId ? getUserImpactOnExpense(e, currentUserId) : 0;
                const payer = personById(e.paidBy);
                const payerLabel =
                  e.paidBy === currentUserId ? "You" : payer?.name.split(" ")[0] ?? "?";
                const grp = groupById(e.groupId);

                return (
                  <button
                    type="button"
                    key={e.id}
                    onClick={() => setActiveNav("group", e.groupId)}
                    className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#FAFAFA] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-12 text-[11px] font-mono-nums text-[#52525B] flex-shrink-0">
                        {formatShortDate(e.date)}
                      </span>
                      <div className="w-7 h-7 rounded-md bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center flex-shrink-0">
                        <CategoryIcon category={e.category} size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[#09090B] truncate">
                          {e.title}
                        </p>
                        <p className="text-[11px] text-[#52525B] truncate">
                          {grp?.name} · Paid by {payerLabel} ({formatINR(e.amount)})
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[13px] font-semibold font-mono-nums flex-shrink-0 ${
                        impact > 0.01
                          ? "text-[#047857]"
                          : impact < -0.01
                          ? "text-[#BE123C]"
                          : "text-[#52525B]"
                      }`}
                    >
                      {Math.abs(impact) < 0.01 ? "—" : formatINR(impact, true)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── GROUP EXPENSE LEDGER ─────────────────────────────────────────────────────
  return (
    <div className="w-full flex-1 min-w-0 space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 pb-3 border-b border-[#E4E4E7]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {currentUser && (
              <button
                type="button"
                onClick={() => setActiveNav("dashboard")}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#52525B] hover:text-[#09090B] mb-1 cursor-pointer"
              >
                <ArrowLeft size={12} /> All Groups
              </button>
            )}
            <h1 className="text-[18px] font-semibold tracking-tight text-[#09090B]">
              {viewTitle}
            </h1>
            <p className="text-[12px] text-[#52525B]">{viewSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeGroup && (
              <>
                <button
                  onClick={() => onShareGroup(activeGroup.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] font-medium text-[#09090B] hover:bg-[#FAFAFA] cursor-pointer"
                >
                  <Share2 size={13} />
                  Share Link
                </button>
                <button
                  onClick={() => onViewMembers(activeGroup.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] font-medium text-[#09090B] hover:bg-[#FAFAFA] cursor-pointer"
                >
                  <Users size={13} />
                  Members ({activeGroup.memberIds.length})
                </button>
                {activeGroupTokens?.keyRegistered && (
                  <button
                    onClick={() => onAddMemberToGroup(activeGroup.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] font-medium text-[#09090B] hover:bg-[#FAFAFA] cursor-pointer"
                  >
                    <UserPlus size={13} /> Member
                  </button>
                )}
              </>
            )}

            {/* Simplify Debts Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={simplifyDebts}
              onClick={toggleSimplifyDebts}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] font-medium text-[#09090B] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
            >
              <span className="text-[#52525B]">Simplify Debts</span>
              <span
                className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                  simplifyDebts ? "bg-[#09090B] justify-end" : "bg-[#E4E4E7] justify-start"
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white" />
              </span>
            </button>

            {canAddExpenseInActiveGroup && (
              <button
                onClick={onNewExpense}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] transition-colors cursor-pointer"
              >
                <Plus size={14} /> Add Expense
              </button>
            )}
          </div>
        </div>

        {/* Access / Join banners for active group */}
        {activeGroup && !activeGroupTokens?.keyRegistered && !tokens[activeGroup.id]?.groupSecret && (
          <div className="px-3 py-2 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center gap-2 text-[12px] text-[#71717A]">
            <Lock size={13} className="flex-shrink-0" />
            <span>
              {activeGroup.memberIds.includes(currentUserId)
                ? "View-only on this device. Approve this sign-in on your other device (or scan Link Another Device) to add expenses."
                : "View-only mode. Ask a group member for the invite link to join or add expenses."}
            </span>
          </div>
        )}

        {activeGroup && tokens[activeGroup.id]?.groupSecret && !activeGroupTokens?.keyRegistered && (
          <div className="px-3 py-2.5 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-between gap-3">
            <span className="text-[12px] text-[#09090B]">
              Join <strong>{activeGroup.name}</strong> to add expenses and track your balance.
            </span>
            <button
              onClick={() => onJoinGroup(activeGroup.id)}
              className="px-3 py-1.5 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] flex-shrink-0 cursor-pointer"
            >
              Join Group
            </button>
          </div>
        )}

        {activeGroup && groupErrors[activeGroup.id] && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#FFF1F2] border border-[#BE123C]/30 flex items-center gap-2 text-[12px] text-[#BE123C]">
            <AlertTriangle size={14} className="flex-shrink-0" />
            <span>{groupErrors[activeGroup.id]}</span>
          </div>
        )}

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#71717A]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expenses, payers, groups..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] text-[#09090B] placeholder:text-[#71717A] focus:outline-none focus:border-[#09090B]"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <SlidersHorizontal size={13} className="text-[#71717A] hidden sm:block mr-0.5" />

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as ExpenseCategory | "all")}
              className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] text-[#09090B] focus:outline-none focus:border-[#09090B]"
            >
              <option value="all">All categories</option>
              {Object.entries(CATEGORY_META).map(([key, { label }]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={payerFilter}
              onChange={(e) => setPayerFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px] text-[#09090B] focus:outline-none focus:border-[#09090B]"
            >
              <option value="all">All payers</option>
              {activeGroupMembers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === currentUserId ? "You" : p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Expense Ledger Table */}
      <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl overflow-hidden">
        <div className="hidden sm:grid grid-cols-[64px_1fr_130px_110px] gap-3 px-4 py-2 bg-[#FAFAFA] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
          <span>Date</span>
          <span>Expense</span>
          <span className="text-right">Total</span>
          <span className="text-right">Your Share</span>
        </div>

        {isLoading && filteredExpenses.length === 0 ? (
          <div className="divide-y divide-[#E4E4E7]">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="px-4 py-3 flex items-center justify-between animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-md bg-[#FAFAFA] border border-[#E4E4E7]" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-36 bg-[#E4E4E7] rounded" />
                    <div className="h-2.5 w-24 bg-[#FAFAFA] rounded" />
                  </div>
                </div>
                <div className="h-3.5 w-14 bg-[#E4E4E7] rounded" />
              </div>
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-3">
            <div className="w-10 h-10 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center mx-auto text-[#71717A]">
              <Receipt size={18} />
            </div>
            <p className="text-[13px] font-medium text-[#09090B]">
              No groups on your account yet
            </p>
            <p className="text-[12px] text-[#71717A] max-w-xs mx-auto">
              Create your first trip or flat group to start splitting expenses.
            </p>
            <button
              onClick={onNewGroup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] cursor-pointer"
            >
              <Plus size={14} /> Create Group
            </button>
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center mx-auto text-[#71717A]">
              <Receipt size={18} />
            </div>
            <p className="text-[13px] font-medium text-[#09090B]">
              No expenses found
            </p>
            <p className="text-[12px] text-[#71717A] max-w-xs mx-auto">
              Press{" "}
              <kbd className="px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E4E4E7] font-mono-nums text-[10px]">
                N
              </kbd>{" "}
              to add an expense.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E4E4E7]">
            {filteredExpenses.map((expense) => {
              const isExpanded = expandedId === expense.id;
              const impact = currentUserId
                ? getUserImpactOnExpense(expense, currentUserId)
                : 0;
              const payer = personById(expense.paidBy);
              const payerLabel =
                expense.paidBy === currentUserId
                  ? "You"
                  : payer?.name.split(" ")[0] ?? "?";
              const grp = groupById(expense.groupId);
              const grpTokens = tokens[expense.groupId];
              const canMutate =
                expense.paidBy === currentUserId &&
                isTokenForUser(grpTokens, currentUserId, true);
              const isPendingSync =
                expense.id.startsWith("offline_") || pendingExpenseIds.has(expense.id);
              const isConfirmingDelete = confirmDeleteId === expense.id;

              return (
                <div key={expense.id} className="transition-colors">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      setExpandedId(isExpanded ? null : expense.id);
                    }}
                    className={`w-full text-left px-4 py-2.5 grid grid-cols-[1fr_auto] sm:grid-cols-[64px_1fr_130px_110px] gap-3 items-center cursor-pointer transition-colors ${
                      isExpanded ? "bg-[#FAFAFA]" : "hover:bg-[#FAFAFA]"
                    }`}
                  >
                    <span className="hidden sm:block text-[12px] font-mono-nums text-[#52525B]">
                      {formatShortDate(expense.date)}
                    </span>

                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 h-7 rounded-md bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center flex-shrink-0">
                        <CategoryIcon category={expense.category} size={14} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-[#09090B] truncate">
                            {expense.title}
                          </span>
                          {isPendingSync && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-medium text-amber-800 flex-shrink-0">
                              Pending sync
                            </span>
                          )}
                          {activeNav !== "group" && grp && (
                            <span className="hidden md:inline-flex text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E4E4E7] text-[#52525B] flex-shrink-0">
                              {grp.name}
                            </span>
                          )}
                          {isExpanded ? (
                            <ChevronDown size={13} className="text-[#52525B] flex-shrink-0" />
                          ) : (
                            <ChevronRight size={13} className="text-[#52525B]/70 flex-shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-[#52525B] truncate">
                          <span className="sm:hidden font-mono-nums mr-1.5">
                            {formatShortDate(expense.date)} ·
                          </span>
                          Paid by {payerLabel} · {expense.splits.length} split
                        </p>
                      </div>
                    </div>

                    <span className="hidden sm:block text-right text-[12px] font-mono-nums text-[#52525B]">
                      {formatINR(expense.amount)}
                    </span>

                    <div className="text-right">
                      <span
                        className={`text-[13px] font-semibold font-mono-nums ${
                          impact > 0.01
                            ? "text-[#047857]"
                            : impact < -0.01
                            ? "text-[#BE123C]"
                            : "text-[#52525B]"
                        }`}
                      >
                        {Math.abs(impact) < 0.01 ? "—" : formatINR(impact, true)}
                      </span>
                      <p className="sm:hidden text-[10px] font-mono-nums text-[#52525B]">
                        of {formatINR(expense.amount)}
                      </p>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-3.5 pt-1 bg-[#FAFAFA] border-t border-[#E4E4E7]/70">
                      <div className="sm:pl-[76px] space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2 text-[11px] text-[#52525B]">
                            <span className="px-2 py-0.5 rounded bg-[#FFFFFF] border border-[#E4E4E7] font-medium text-[#09090B]">
                              {CATEGORY_META[expense.category]?.label}
                            </span>
                            <span>{expense.splits.length} participants</span>
                          </div>

                          {canMutate && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  onEditExpense(expense);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFFFFF] border border-[#E4E4E7] text-[11px] font-medium text-[#09090B] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                              >
                                <Pencil size={11} /> Edit
                              </button>
                              {isConfirmingDelete ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      deleteExpense(expense.groupId, expense.id);
                                      setConfirmDeleteId(null);
                                      setExpandedId(null);
                                    }}
                                    className="px-2.5 py-1 rounded-md bg-[#BE123C] text-white text-[11px] font-medium hover:bg-[#9F1239] cursor-pointer"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      setConfirmDeleteId(null);
                                    }}
                                    className="px-2 py-1 rounded-md bg-[#FFFFFF] border border-[#E4E4E7] text-[11px] text-[#52525B] hover:text-[#09090B] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setConfirmDeleteId(expense.id);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFFFFF] border border-[#E4E4E7] text-[11px] font-medium text-[#BE123C] hover:bg-[#FFF1F2] transition-colors cursor-pointer"
                                >
                                  <Trash2 size={11} /> Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {expense.splits.map((s) => {
                            const member = personById(s.personId);
                            const displayName =
                              s.personId === currentUserId
                                ? "You"
                                : s.name || member?.name.split(" ")[0] || "?";
                            const isPayer = s.personId === expense.paidBy;
                            return (
                              <div
                                key={s.personId}
                                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[12px]"
                              >
                                <span className="truncate text-[#09090B]">
                                  {displayName}
                                  {isPayer && (
                                    <span className="ml-1 text-[10px] text-[#71717A]">
                                      (paid)
                                    </span>
                                  )}
                                </span>
                                <span className="font-mono-nums font-medium text-[#09090B] flex-shrink-0 ml-2">
                                  {formatINR(s.share)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {activeNav === "group" && activeGroupId && hasMoreExpensesByGroup[activeGroupId] && (
          <div className="px-4 py-3 border-t border-[#E4E4E7] bg-[#FAFAFA] flex justify-center">
            <button
              type="button"
              disabled={loadingOlderGroupId === activeGroupId}
              onClick={() => void loadOlderExpenses(activeGroupId)}
              className="px-3.5 py-1.5 rounded-lg border border-[#E4E4E7] bg-[#FFFFFF] text-[12px] font-medium text-[#09090B] hover:bg-[#FAFAFA] disabled:opacity-50 cursor-pointer"
            >
              {loadingOlderGroupId === activeGroupId
                ? "Loading older expenses..."
                : "Load older expenses"}
            </button>
          </div>
        )}
      </div>

      {activeNav === "group" && activeGroupId && (() => {
        const groupSettlements = settlements
          .filter((s) => s.groupId === activeGroupId)
          .slice(0, 10);
        if (groupSettlements.length === 0) return null;
        return (
          <div className="bg-[#FFFFFF] border border-[#E4E4E7] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#FAFAFA] border-b border-[#E4E4E7] flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#09090B]">
                Recorded Settlements
              </span>
              <span className="text-[11px] text-[#52525B]">
                {groupSettlements.length} shown
              </span>
            </div>
            <div className="divide-y divide-[#E4E4E7]">
              {groupSettlements.map((s) => renderSettlementRow(s, false))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
