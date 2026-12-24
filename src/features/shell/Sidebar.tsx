import { motion } from "motion/react";
import { isTokenForUser, useAppStore } from "@/store";
import type { Expense, Group, Settlement } from "@/domain/types";
import { Icon } from "@/components/Icon";
import { SNAPPY_SPRING } from "@/components/motion";
import { SidebarBrandHeader } from "@/features/shell/sidebar/SidebarBrandHeader";
import { SidebarFooter } from "@/features/shell/sidebar/SidebarFooter";
import { SidebarGroups } from "@/features/shell/sidebar/SidebarGroups";
import { SidebarNav } from "@/features/shell/sidebar/SidebarNav";
import { SidebarNewExpenseButton } from "@/features/shell/sidebar/SidebarNewExpenseButton";

export { MobileAccountSheet } from "@/features/shell/sidebar/MobileAccountSheet";
export type { MobileAccountSheetProps } from "@/features/shell/sidebar/MobileAccountSheet";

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
  const { currentUser, tokens } = useAppStore();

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

  return (
    <aside
      aria-label="Workspace sidebar"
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
        <SidebarBrandHeader
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
        />

        {/* Primary CTA: + New expense */}
        <SidebarNewExpenseButton
          collapsed={collapsed}
          canCreateExpense={canCreateExpense}
          onNewExpense={onNewExpense}
        />

        {/* Primary navigation */}
        <SidebarNav
          collapsed={collapsed}
          hasTrustedAccountAccess={hasTrustedAccountAccess}
          unreadNudgesCount={unreadNudgesCount}
          onOpenVerify={onOpenVerify}
        />

        {/* Groups List */}
        <SidebarGroups
          collapsed={collapsed}
          groups={groups}
          activeVisibleGroups={activeVisibleGroups}
          archivedVisibleGroups={archivedVisibleGroups}
          expenses={expenses}
          settlements={settlements}
          onNewGroup={onNewGroup}
        />
      </div>

      {/* Footer: Sync Status + Profile Card */}
      <SidebarFooter
        collapsed={collapsed}
        hasTrustedAccountAccess={hasTrustedAccountAccess}
        isFetching={isFetching}
        onRefresh={onRefresh}
        onToggleCollapse={onToggleCollapse}
        onOpenIdentity={onOpenIdentity}
      />
    </aside>
  );
}
