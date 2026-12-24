import { useState } from "react";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import { computeMemberSpend } from "@/domain/ledger/balances";
import { useAppStore } from "@/store";
import type { Expense, Group, Settlement } from "@/domain/types";
import { Badge } from "@/components/Badge";
import { AnimatedAmount } from "@/components/AnimatedAmount";
import { Icon } from "@/components/Icon";
import { getGroupIconName } from "@/pages/dashboard/getGroupIconName";

interface ArchivedGroupsProps {
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
}

export function ArchivedGroups({
  groups: archivedDisplayGroups,
  expenses,
  settlements,
}: ArchivedGroupsProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const [archivedOpen, setArchivedOpen] = useState(false);

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        aria-expanded={archivedOpen}
        onClick={() => setArchivedOpen((prev) => !prev)}
        className="min-h-tap md:min-h-control-sm -ml-1 px-1 inline-flex items-center gap-1.5 rounded-md text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <Icon name="archive" size={14} />
        <span>Archived ({archivedDisplayGroups.length})</span>
        <Icon
          name={archivedOpen ? "expand_less" : "expand_more"}
          size={15}
        />
      </button>

      {archivedOpen && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {archivedDisplayGroups.map((g) => {
            const gExp = expenses.filter((e) => e.groupId === g.id);
            const gSet = settlements.filter((s) => s.groupId === g.id);
            const bal = computeGroupBalancesWithKitty(g, gExp, gSet).balances;
            const net = currentUserId ? bal[currentUserId] ?? 0 : 0;
            const totalSpend = computeMemberSpend(gExp).totalPaise / 100;

            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveNav("group", g.id)}
                className="w-full text-left bg-light-surface-card border border-warm-stone rounded-xl p-3.5 sm:p-4 min-h-tap-lg flex items-center justify-between gap-3 opacity-80 hover:opacity-100 hover:border-light-outline-strong transition cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-light-surface-subtle border border-warm-stone text-light-on-surface-muted flex items-center justify-center shrink-0">
                    <Icon
                      name={getGroupIconName(g.category)}
                      size={18}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-title-md font-semibold text-light-on-surface truncate">
                        {g.name}
                      </h3>
                      <Badge variant="neutral" size="sm">
                        Archived
                      </Badge>
                    </div>
                    <p className="text-body-sm text-light-on-surface-muted truncate">
                      {g.memberIds.length}{" "}
                      {g.memberIds.length === 1 ? "member" : "members"}{" "}
                      ·{" "}
                      <span>
                        <AnimatedAmount amount={totalSpend} />
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {Math.abs(net) < 0.01 ? (
                    <Badge variant="neutral" size="sm">
                      Settled
                    </Badge>
                  ) : (
                    <Badge
                      variant={net > 0 ? "emerald" : "coral"}
                      size="sm"
                    >
                      <AnimatedAmount amount={net} showSign />
                    </Badge>
                  )}
                  <Icon
                    name="chevron_right"
                    size={18}
                    className="text-light-on-surface-muted"
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
