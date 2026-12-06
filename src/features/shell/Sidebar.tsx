import { useState } from "react";
import { motion } from "motion/react";
import { CATEGORY_META } from "@/core/categories";
import { computeGroupBalances, formatINR } from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import type {
  Expense,
  ExpenseCategory,
  Group,
  NavSection,
  Settlement,
} from "@/core/types";
import { BottomSheet } from "@/ui/BottomSheet";
import { BrandLogo } from "@/ui/BrandLogo";
import { Button } from "@/ui/Button";
import { Icon, type IconName } from "@/ui/Icon";
import { FADE_TRANSITION, SNAPPY_SPRING } from "@/ui/motion";

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function mapGroupCategory(category: string): ExpenseCategory {
  const c = category.toLowerCase();
  if (["trip", "travel", "vacation"].includes(c)) return "transport";
  if (["rent", "apartment", "house", "home", "stay"].includes(c)) return "stay";
  if (["food", "restaurant", "dinner"].includes(c)) return "food";
  if (["groceries"].includes(c)) return "groceries";
  if (["utilities", "bills"].includes(c)) return "utilities";
  if (["entertainment", "movie", "sports", "badminton"].includes(c))
    return "entertainment";
  return "other";
}

export interface SidebarProps {
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  hasTrustedAccountAccess: boolean;
  isFetching?: boolean;
  collapsed?: boolean;
  unreadNudgesCount?: number;
  onToggleCollapse?: () => void;
  onRefresh?: () => void | Promise<void>;
  onNewExpense: () => void;
  onNewGroup: () => void;
  onOpenIdentity: () => void;
  onOpenVerify?: () => void;
}

export function Sidebar({
  groups,
  expenses,
  settlements,
  hasTrustedAccountAccess,
  isFetching = false,
  collapsed = false,
  unreadNudgesCount = 0,
  onToggleCollapse,
  onRefresh,
  onNewExpense,
  onNewGroup,
  onOpenIdentity,
  onOpenVerify,
}: SidebarProps) {
  const {
    currentUser,
    tokens,
    pendingQueue,
    conflicts,
    activeNav,
    activeGroupId,
    isSyncingQueue,
    isOnline,
    setActiveNav,
    flushQueue,
    renameCurrentUser,
    logoutUser,
    pushToast,
  } = useAppStore();

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [confirmingSwitch, setConfirmingSwitch] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const unsyncedCount = pendingQueue.length + conflicts.length;

  const currentUserId = currentUser?.id ?? "";
  const visibleGroups = groups.filter((g) =>
    isTokenForUser(tokens[g.id], currentUserId)
  );
  const activeVisibleGroups = visibleGroups.filter((g) => !g.archivedAt);
  const archivedVisibleGroups = visibleGroups.filter((g) => !!g.archivedAt);
  const canCreateExpense =
    !!currentUser &&
    activeVisibleGroups.some((g) =>
      isTokenForUser(tokens[g.id], currentUserId, true)
    );

  const navItems: { id: NavSection; label: string; icon: IconName }[] = [
    { id: "dashboard", label: "Dashboard", icon: "grid_view" },
    { id: "activity", label: "Activity", icon: "receipt_long" },
    { id: "friends", label: "Friends", icon: "group" },
    ...(hasTrustedAccountAccess
      ? [{ id: "devices" as const, label: "Trusted Devices", icon: "devices" as const }]
      : []),
  ];

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() || savingName) return;
    setSavingName(true);
    try {
      await renameCurrentUser(nameInput);
      setEditingName(false);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update name",
        "error"
      );
    } finally {
      setSavingName(false);
    }
  };

  const renderSyncPill = () => {
    if (!isOnline) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-tint text-on-amber-tint text-[0.6875rem] leading-4 font-semibold shrink-0 whitespace-nowrap">
          <span
            className="w-1.5 h-1.5 rounded-full bg-amber shrink-0"
            aria-hidden="true"
          />
          <span>Offline</span>
        </span>
      );
    }

    if (isSyncingQueue) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-tint text-on-amber-tint text-[0.6875rem] leading-4 font-semibold shrink-0 whitespace-nowrap">
          <span
            className="w-1.5 h-1.5 rounded-full bg-amber animate-pulse shrink-0"
            aria-hidden="true"
          />
          <span>Syncing...</span>
        </span>
      );
    }

    if (pendingQueue.length > 0) {
      return (
        <button
          type="button"
          onClick={() => void flushQueue()}
          aria-label="Sync pending changes"
          title="Sync pending changes"
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-tint text-on-amber-tint text-[0.6875rem] leading-4 font-semibold shrink-0 whitespace-nowrap cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <span
            className="w-1.5 h-1.5 rounded-full bg-amber shrink-0"
            aria-hidden="true"
          />
          <span>{pendingQueue.length} pending</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => {
          if (currentUser && onRefresh) {
            void onRefresh();
          }
        }}
        disabled={!currentUser || !onRefresh || isFetching}
        aria-label="Sync from server"
        title="Sync from server"
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle text-[0.6875rem] leading-4 font-semibold shrink-0 whitespace-nowrap disabled:opacity-60 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <span
          className={`w-1.5 h-1.5 rounded-full bg-emerald shrink-0 ${
            isFetching ? "animate-pulse" : ""
          }`}
          aria-hidden="true"
        />
        <span>{isFetching ? "Syncing..." : "Synced"}</span>
      </button>
    );
  };

  const syncDotClass = !isOnline || isSyncingQueue || pendingQueue.length > 0
    ? `bg-amber ${isSyncingQueue ? "animate-pulse" : ""}`
    : `bg-emerald ${isFetching ? "animate-pulse" : ""}`;

  const syncTitle = !isOnline
    ? "Offline"
    : isSyncingQueue
    ? "Syncing changes..."
    : pendingQueue.length > 0
    ? `${pendingQueue.length} pending — click to sync`
    : "Synced — click to refresh";

  return (
    <aside
      aria-label="Workspace Sidebar"
      data-collapsible={collapsed ? "icon" : "expanded"}
      className="relative hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen border-r border-warm-stone bg-alabaster justify-between select-none"
    >
      {/* Floating outside-sidebar expand trigger when collapsed */}
      {collapsed && onToggleCollapse && (
        <motion.button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Expand sidebar"
          title="Expand sidebar (Ctrl+B)"
          whileTap={{ scale: 0.96 }}
          transition={SNAPPY_SPRING}
          className="hidden md:flex absolute top-3.5 left-[calc(100%+8px)] z-30 w-8 h-8 rounded-lg bg-light-surface-card border border-warm-stone shadow-sm items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <Icon name="panel_left" size={16} />
        </motion.button>
      )}

      <div
        className={`space-y-4 overflow-y-auto flex-1 min-h-0 ${
          collapsed ? "px-2 py-3" : "p-3 lg:p-4"
        }`}
      >
        {/* Brand Header + Collapse Trigger */}
        <motion.div
          key={collapsed ? "brand-collapsed" : "brand-expanded"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={FADE_TRANSITION}
        >
          {collapsed ? (
            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Expand sidebar (Ctrl+B)"
                aria-label="Expand sidebar"
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                <BrandLogo size={24} />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <BrandLogo size={24} />
                <span className="font-semibold text-title-md tracking-tight text-light-on-surface whitespace-nowrap">
                  Splitr
                </span>
                <span className="hidden xl:inline-flex text-[0.6875rem] leading-4 font-mono font-medium px-1.5 py-0.5 rounded bg-light-surface-card border border-warm-stone text-light-on-surface-muted shrink-0">
                  INR
                </span>
              </div>

              {onToggleCollapse && (
                <motion.button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar (Ctrl+B)"
                  whileTap={{ scale: 0.96 }}
                  transition={SNAPPY_SPRING}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  <Icon name="panel_left" size={16} />
                </motion.button>
              )}
            </div>
          )}
        </motion.div>

        {/* Primary CTA: + New Expense */}
        {collapsed ? (
          <div className="flex justify-center">
            <motion.button
              type="button"
              onClick={onNewExpense}
              disabled={!canCreateExpense}
              aria-label="New Expense"
              title="New Expense (N)"
              whileTap={canCreateExpense ? { scale: 0.96 } : undefined}
              transition={SNAPPY_SPRING}
              className="w-10 h-10 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="add" size={18} />
            </motion.button>
          </div>
        ) : (
          <motion.button
            type="button"
            onClick={onNewExpense}
            disabled={!canCreateExpense}
            whileTap={canCreateExpense ? { scale: 0.96 } : undefined}
            transition={SNAPPY_SPRING}
            className="w-full min-h-[44px] px-4 rounded-full bg-obsidian text-on-obsidian text-body-sm font-semibold flex items-center justify-between hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <span className="inline-flex items-center gap-2">
              <Icon name="add" size={16} />
              <span>New Expense</span>
            </span>
            <kbd className="px-2 py-0.5 rounded-sm bg-light-secondary text-on-obsidian font-mono text-[0.6875rem] leading-4 font-medium">
              N
            </kbd>
          </motion.button>
        )}

        {/* Primary Navigation */}
        <nav aria-label="Workspace Navigation" className="space-y-1">
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={FADE_TRANSITION}
            >
              <p className="px-2.5 pb-1 text-[0.6875rem] leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted">
                Workspace
              </p>
            </motion.div>
          )}
          {navItems.map((item) => {
            const active = activeNav === item.id;
            const showUnreadDot =
              item.id === "activity" && unreadNudgesCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                aria-label={
                  showUnreadDot
                    ? `${item.label} (${unreadNudgesCount} unread)`
                    : item.label
                }
                title={collapsed ? item.label : undefined}
                onClick={() => setActiveNav(item.id, null)}
                className={
                  collapsed
                    ? `relative w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                        active
                          ? "bg-light-surface-card border border-warm-stone text-light-on-surface"
                          : "text-light-on-surface-muted hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                      }`
                    : `w-full min-h-[40px] px-3 rounded-lg flex items-center gap-2 text-body-sm font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                        active
                          ? "bg-light-surface-card border border-warm-stone text-light-on-surface"
                          : "text-light-on-surface-muted hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                      }`
                }
              >
                <Icon name={item.icon} size={18} />
                {collapsed && showUnreadDot && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-coral"
                  />
                )}
                {!collapsed && (
                  <motion.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={FADE_TRANSITION}
                    className="truncate"
                  >
                    {item.label}
                  </motion.span>
                )}
                {!collapsed && showUnreadDot && (
                  <span
                    aria-hidden="true"
                    className="ml-auto w-2 h-2 rounded-full bg-coral shrink-0"
                  />
                )}
              </button>
            );
          })}
          {currentUser && !hasTrustedAccountAccess && (
            <button
              type="button"
              aria-current={activeNav === "devices" ? "page" : undefined}
              aria-label="Verify device"
              title={collapsed ? "Verify device" : undefined}
              onClick={() =>
                onOpenVerify ? onOpenVerify() : setActiveNav("devices", null)
              }
              className={
                collapsed
                  ? `w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                      activeNav === "devices"
                        ? "bg-light-surface-card border border-warm-stone text-light-on-surface"
                        : "text-on-amber-tint hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                    }`
                  : `w-full min-h-[40px] px-3 rounded-lg flex items-center gap-2 text-body-sm font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                      activeNav === "devices"
                        ? "bg-light-surface-card border border-warm-stone text-light-on-surface"
                        : "text-on-amber-tint hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                    }`
              }
            >
              <Icon name="lock" size={18} />
              {!collapsed && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={FADE_TRANSITION}
                  className="truncate"
                >
                  Verify device
                </motion.span>
              )}
            </button>
          )}
        </nav>

        {/* Groups List */}
        <div
          className={`space-y-1.5 ${
            collapsed ? "pt-2 border-t border-warm-stone" : ""
          }`}
        >
          <motion.div
            key={collapsed ? "groups-hdr-collapsed" : "groups-hdr-expanded"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={FADE_TRANSITION}
          >
            {collapsed ? (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={onNewGroup}
                  aria-label="New Group"
                  title="New Group"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  <Icon name="add" size={16} />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between px-2.5">
                <p className="text-[0.6875rem] leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted">
                  Groups
                </p>
                <button
                  type="button"
                  onClick={onNewGroup}
                  aria-label="New Group"
                  title="New Group"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  <Icon name="add" size={14} />
                </button>
              </div>
            )}
          </motion.div>

          {visibleGroups.length === 0 ? (
            !collapsed && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={FADE_TRANSITION}
              >
                <p className="px-2.5 py-2 text-label-sm text-light-on-surface-muted">
                  {groups.length > 0
                    ? "Verify device to unlock groups"
                    : "No groups yet"}
                </p>
              </motion.div>
            )
          ) : (
            <div className="space-y-1">
              {activeVisibleGroups.map((group) => {
                const gExpenses = expenses.filter((e) => e.groupId === group.id);
                const gSettlements = settlements.filter(
                  (s) => s.groupId === group.id
                );
                const balances = computeGroupBalances(
                  group.memberIds,
                  gExpenses,
                  gSettlements
                );
                const net = currentUserId ? balances[currentUserId] ?? 0 : 0;
                const isSelected =
                  activeNav === "group" && activeGroupId === group.id;
                const mappedCategory = mapGroupCategory(group.category);
                const iconName = CATEGORY_META[mappedCategory].iconName;
                const netText =
                  Math.abs(net) < 0.01 ? "Settled" : formatINR(net, true);

                if (collapsed) {
                  return (
                    <button
                      key={group.id}
                      type="button"
                      aria-current={isSelected ? "page" : undefined}
                      aria-label={`${group.name} (${netText})`}
                      title={`${group.name} · ${netText}`}
                      onClick={() => setActiveNav("group", group.id)}
                      className={`relative w-10 h-10 mx-auto rounded-xl flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                        isSelected
                          ? "bg-light-surface-card border border-warm-stone text-light-on-surface"
                          : "text-light-on-surface-muted hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                      }`}
                    >
                      <Icon name={iconName} size={17} />
                      {Math.abs(net) >= 0.01 && (
                        <span
                          aria-hidden="true"
                          className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                            net > 0 ? "bg-emerald" : "bg-coral"
                          }`}
                        />
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={group.id}
                    type="button"
                    aria-current={isSelected ? "page" : undefined}
                    onClick={() => setActiveNav("group", group.id)}
                    className={`w-full min-h-[40px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-body-sm transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                      isSelected
                        ? "bg-light-surface-card border border-warm-stone text-light-on-surface font-semibold"
                        : "text-light-on-surface-muted hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        name={iconName}
                        size={15}
                        className="text-light-on-surface-muted shrink-0"
                      />
                      <span className="truncate">{group.name}</span>
                    </span>

                    <span
                      className={`text-[0.6875rem] leading-4 font-mono tabular-mono font-medium shrink-0 ${
                        net > 0.01
                          ? "text-light-success"
                          : net < -0.01
                          ? "text-light-error"
                          : "text-light-on-surface-muted"
                      }`}
                    >
                      {netText}
                    </span>
                  </button>
                );
              })}

              {archivedVisibleGroups.length > 0 && !collapsed && (
                <div className="pt-2">
                  <button
                    type="button"
                    aria-expanded={archivedOpen}
                    onClick={() => setArchivedOpen((prev) => !prev)}
                    className="w-full min-h-[34px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-[0.6875rem] leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>Archived ({archivedVisibleGroups.length})</span>
                    <Icon
                      name={archivedOpen ? "expand_less" : "expand_more"}
                      size={14}
                    />
                  </button>

                  {archivedOpen && (
                    <div className="mt-1 space-y-1">
                      {archivedVisibleGroups.map((group) => {
                        const isSelected =
                          activeNav === "group" && activeGroupId === group.id;
                        const mappedCategory = mapGroupCategory(group.category);
                        const iconName = CATEGORY_META[mappedCategory].iconName;
                        return (
                          <button
                            key={group.id}
                            type="button"
                            aria-current={isSelected ? "page" : undefined}
                            onClick={() => setActiveNav("group", group.id)}
                            className={`w-full min-h-[38px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-body-sm transition-colors cursor-pointer opacity-80 hover:opacity-100 ${
                              isSelected
                                ? "bg-light-surface-card border border-warm-stone text-light-on-surface font-semibold"
                                : "text-light-on-surface-muted hover:bg-light-surface-subtle hover:text-light-on-surface border border-transparent"
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Icon
                                name={iconName}
                                size={14}
                                className="text-light-on-surface-muted shrink-0"
                              />
                              <span className="truncate">{group.name}</span>
                            </span>
                            <Icon
                              name="archive"
                              size={12}
                              className="text-light-on-surface-muted shrink-0"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer: Sync Status + Profile Card */}
      <div
        className={`border-t border-warm-stone shrink-0 ${
          collapsed ? "p-2" : "p-3"
        }`}
      >
        <motion.div
          key={collapsed ? "footer-collapsed" : "footer-expanded"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={FADE_TRANSITION}
          className={collapsed ? "flex flex-col items-center gap-2" : "space-y-2"}
        >
          {collapsed ? (
            <span
              title={syncTitle}
              aria-label={syncTitle}
              className="w-7 h-7 rounded-full bg-light-surface-card border border-warm-stone flex items-center justify-center"
            >
              <span
                className={`w-2 h-2 rounded-full ${syncDotClass}`}
                aria-hidden="true"
              />
            </span>
          ) : (
            <div className="flex items-center justify-between px-0.5">
              {renderSyncPill()}
            </div>
          )}

          {currentUser ? (
            collapsed ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={`${currentUser.name} · Expand sidebar`}
                aria-label={`${currentUser.name} — Expand sidebar`}
                className="w-10 h-10 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-label-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                {getInitials(currentUser.name)}
              </button>
            ) : (
              <div className="bg-light-surface-card border border-warm-stone rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-[0.6875rem] leading-4 font-semibold shrink-0">
                    {getInitials(currentUser.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    {editingName ? (
                      <form
                        onSubmit={(e) => void handleRenameSubmit(e)}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          disabled={savingName}
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape" && !savingName) {
                              setEditingName(false);
                            }
                          }}
                          aria-label="Display name"
                          className="w-full min-w-0 px-2 py-1 rounded-md bg-alabaster border border-warm-stone text-label-sm text-light-on-surface focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-50"
                        />
                        <button
                          type="submit"
                          disabled={savingName}
                          aria-label="Save display name"
                          title={savingName ? "Saving..." : "Save"}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-light-success hover:bg-emerald-tint shrink-0 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                        >
                          <Icon
                            name="check"
                            size={13}
                            className={savingName ? "animate-pulse" : undefined}
                          />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-body-sm font-semibold text-light-on-surface truncate">
                          {currentUser.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setNameInput(currentUser.name);
                            setEditingName(true);
                          }}
                          aria-label="Edit your display name"
                          title="Edit your display name"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle shrink-0 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                        >
                          <Icon name="edit" size={12} />
                        </button>
                      </div>
                    )}
                    <p className="text-[0.6875rem] leading-4 text-light-on-surface-muted truncate">
                      {hasTrustedAccountAccess
                        ? "Trusted device"
                        : "Limited access"}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-warm-stone">
                  {confirmingSwitch && unsyncedCount > 0 ? (
                    <div className="space-y-2">
                      <p
                        role="alert"
                        className="text-label-sm text-on-amber-tint bg-amber-tint border border-amber/30 rounded-lg px-2.5 py-2 leading-snug"
                      >
                        {unsyncedCount} unsynced{" "}
                        {unsyncedCount === 1 ? "item" : "items"} will be
                        discarded. Switch anyway?
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmingSwitch(false);
                            void logoutUser();
                          }}
                          className="flex-1 min-h-[34px] px-2.5 rounded-full bg-coral text-on-obsidian text-label-sm font-semibold hover:bg-light-error transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                        >
                          Switch anyway
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingSwitch(false)}
                          className="min-h-[34px] px-2.5 rounded-full bg-alabaster border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (unsyncedCount > 0) {
                          setConfirmingSwitch(true);
                          return;
                        }
                        void logoutUser();
                      }}
                      className="w-full flex items-center gap-2 px-1.5 py-1 rounded-md text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                    >
                      <Icon name="swap_horiz" size={14} />
                      <span>Switch account</span>
                    </button>
                  )}
                </div>
              </div>
            )
          ) : collapsed ? (
            <button
              type="button"
              onClick={onOpenIdentity}
              title="Sign in"
              aria-label="Sign in"
              className="w-10 h-10 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="key" size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenIdentity}
              className="w-full min-h-[42px] px-4 rounded-full bg-obsidian text-on-obsidian text-body-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              Sign in
            </button>
          )}
        </motion.div>
      </div>
    </aside>
  );
}

export interface MobileAccountSheetProps {
  isOpen: boolean;
  onClose: () => void;
  hasTrustedAccountAccess: boolean;
  isFetching?: boolean;
  onRefresh?: () => void | Promise<void>;
  onOpenIdentity: () => void;
  onOpenAccountLink: () => void;
}

/**
 * Mobile profile & sync drawer triggered from the top-right avatar on < 768px.
 */
export function MobileAccountSheet({
  isOpen,
  onClose,
  hasTrustedAccountAccess,
  isFetching = false,
  onRefresh,
  onOpenIdentity,
  onOpenAccountLink,
}: MobileAccountSheetProps) {
  const {
    currentUser,
    isOnline,
    isSyncingQueue,
    pendingQueue,
    conflicts,
    pendingApprovalRequest,
    approvalStatus,
    flushQueue,
    renameCurrentUser,
    logoutUser,
    pushToast,
  } = useAppStore();

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [confirmingSwitch, setConfirmingSwitch] = useState(false);
  const unsyncedCount = pendingQueue.length + conflicts.length;

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() || savingName) return;
    setSavingName(true);
    try {
      await renameCurrentUser(nameInput);
      setEditingName(false);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update name",
        "error"
      );
    } finally {
      setSavingName(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        setEditingName(false);
        setConfirmingSwitch(false);
        onClose();
      }}
      title={currentUser ? currentUser.name : "Account"}
      subtitle={currentUser?.email}
    >
      <div className="p-5 space-y-4">
        {/* Sync bar */}
        <div className="bg-alabaster border border-warm-stone rounded-xl p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isSyncingQueue
                  ? "bg-amber animate-pulse"
                  : !isOnline || pendingQueue.length > 0
                  ? "bg-amber"
                  : isFetching
                  ? "bg-emerald animate-pulse"
                  : "bg-emerald"
              }`}
              aria-hidden="true"
            />
            <span className="text-body-sm font-semibold text-light-on-surface">
              {!isOnline
                ? `Offline${pendingQueue.length > 0 ? ` • ${pendingQueue.length} pending` : ""}`
                : isSyncingQueue
                ? "Syncing changes..."
                : pendingQueue.length > 0
                ? `${pendingQueue.length} pending sync`
                : "All changes synced"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isOnline && pendingQueue.length > 0 && !isSyncingQueue && (
              <button
                type="button"
                onClick={() => void flushQueue()}
                className="min-h-[36px] px-3 rounded-full bg-obsidian text-on-obsidian text-label-sm font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                Sync now
              </button>
            )}
            {currentUser && onRefresh && (
              <button
                type="button"
                onClick={() => void onRefresh()}
                disabled={isFetching}
                className="min-h-[36px] px-3 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle disabled:opacity-40 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                {isFetching ? "Refreshing..." : "Refresh"}
              </button>
            )}
          </div>
        </div>

        {currentUser ? (
          <div className="space-y-3">
            {editingName ? (
              <form
                onSubmit={(e) => void handleRenameSubmit(e)}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  autoFocus
                  disabled={savingName}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && !savingName) {
                      setEditingName(false);
                    }
                  }}
                  aria-label="Edit display name"
                  className="min-h-[44px] flex-1 min-w-0 px-4 rounded-full bg-alabaster border border-warm-stone text-body-md text-light-on-surface focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-50"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={savingName}
                  loadingText="Saving..."
                  className="min-h-[44px] px-4 shrink-0"
                >
                  Save
                </Button>
                <button
                  type="button"
                  disabled={savingName}
                  onClick={() => setEditingName(false)}
                  className="min-h-[44px] px-3 rounded-full bg-alabaster border border-warm-stone text-body-sm font-semibold text-light-on-surface cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNameInput(currentUser.name);
                  setEditingName(true);
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-light-surface-card border border-warm-stone flex items-center justify-between text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-subtle cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                <span>Edit display name</span>
                <span className="text-label-sm text-light-on-surface-muted font-normal truncate max-w-[160px]">
                  {currentUser.name}
                </span>
              </button>
            )}

            {hasTrustedAccountAccess &&
              !pendingApprovalRequest &&
              !approvalStatus && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccountLink();
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-obsidian text-on-obsidian flex items-center justify-center gap-2 text-label-lg font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  <span>Link Another Device</span>
                </button>
              )}

            {confirmingSwitch && unsyncedCount > 0 ? (
              <div className="rounded-xl bg-amber-tint border border-amber/30 p-3.5 space-y-3">
                <p
                  role="alert"
                  className="text-body-sm font-medium text-on-amber-tint"
                >
                  {unsyncedCount} unsynced{" "}
                  {unsyncedCount === 1 ? "item" : "items"} will be discarded.
                  Switch anyway?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingSwitch(false);
                      void logoutUser();
                      onClose();
                    }}
                    className="flex-1 min-h-[44px] px-4 rounded-full bg-coral text-on-obsidian text-label-sm font-semibold hover:bg-light-error transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    Switch anyway
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingSwitch(false)}
                    className="min-h-[44px] px-4 rounded-full bg-alabaster border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (unsyncedCount > 0) {
                    setConfirmingSwitch(true);
                    return;
                  }
                  void logoutUser();
                  onClose();
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-light-surface-card border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle flex items-center justify-center text-label-lg font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                Switch account
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenIdentity();
            }}
            className="w-full min-h-[48px] px-4 rounded-full bg-obsidian text-on-obsidian text-label-lg font-semibold cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            Sign in
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
