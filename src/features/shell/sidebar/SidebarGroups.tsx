import { useState } from "react";
import { motion } from "motion/react";
import { CATEGORY_META } from "@/core/categories";
import { isDirectLedger } from "@/core/directLedger";
import { computeGroupBalancesWithKitty, formatINR } from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import type { Expense, Group, Settlement } from "@/core/types";
import { Icon } from "@/ui/Icon";
import { FADE_TRANSITION } from "@/ui/motion";
import { mapGroupCategory } from "./sidebarUtils";

interface SidebarGroupsProps {
  collapsed: boolean;
  groups: Group[];
  activeVisibleGroups: Group[];
  archivedVisibleGroups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  onNewGroup: () => void;
}

/** Groups list with per-group net balance and a collapsible archived section. */
export function SidebarGroups({
  collapsed,
  groups,
  activeVisibleGroups,
  archivedVisibleGroups,
  expenses,
  settlements,
  onNewGroup,
}: SidebarGroupsProps) {
  const { currentUser, activeNav, activeGroupId, setActiveNav, tokens, openEmailSheet } =
    useAppStore();
  const [archivedOpen, setArchivedOpen] = useState(false);
  const currentUserId = currentUser?.id ?? "";
  const visibleGroups = [...activeVisibleGroups, ...archivedVisibleGroups];
  // A group that only invited an unverified email can't be opened yet: offer the email code instead.
  const openGroup = (group: Group) => {
    if (
      group.emailVerificationRequired &&
      !isTokenForUser(tokens[group.id], currentUserId, true)
    ) {
      openEmailSheet("verify");
      return;
    }
    setActiveNav("group", group.id);
  };

  return (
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
              aria-label="New group"
              title="New group"
              className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="add" size={16} />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between px-2.5">
            <p className="text-caption leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted">
              Groups
            </p>
            <button
              type="button"
              onClick={onNewGroup}
              aria-label="New group"
              title="New group"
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
            const { balances } = computeGroupBalancesWithKitty(
              group,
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
                  onClick={() => openGroup(group)}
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
                onClick={() => openGroup(group)}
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
                  {isDirectLedger(group) && (
                    <span
                      className="shrink-0 rounded-full border border-warm-stone px-1.5 text-micro leading-4 font-semibold text-light-on-surface-muted"
                      title="1:1 ledger"
                    >
                      1:1
                    </span>
                  )}
                </span>

                <span
                  className={`text-caption leading-4 font-mono tabular-mono font-medium shrink-0 ${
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
                className="w-full min-h-[44px] md:min-h-[34px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-caption leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer"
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
                        onClick={() => openGroup(group)}
                        className={`w-full min-h-[44px] md:min-h-[38px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-body-sm transition-colors cursor-pointer opacity-80 hover:opacity-100 ${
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
  );
}
