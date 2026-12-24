import { useMemo } from "react";
import { motion } from "motion/react";
import { CATEGORY_META } from "@/domain/categories";
import {
  expenseStatusOf,
  getUserImpactOnExpense,
  isActiveExpense,
} from "@/domain/ledger/balances";
import { formatINR, formatShortDate } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import type { Expense, Group, Person } from "@/domain/types";
import { Card } from "@/components/Card";
import { CurrencyText } from "@/components/CurrencyText";
import { CategoryGlyph, Icon } from "@/components/Icon";
import { LIST_SPRING, staggerDelay } from "@/components/motion";
import { StatusTag } from "@/components/StatusTag";

interface RecentExpensesProps {
  expenses: Expense[];
  groups: Group[];
  people: Person[];
  /** Only expenses from groups this device can open are listed. */
  accessibleGroupIds: Set<string>;
  onInspectExpense?: (expense: Expense) => void;
}

/** The five newest expenses across every group. */
export function RecentExpenses({
  expenses,
  groups,
  people,
  accessibleGroupIds,
  onInspectExpense,
}: RecentExpensesProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  const pendingQueue = useAppStore((s) => s.pendingQueue);
  const setActiveNav = useAppStore((s) => s.setActiveNav);

  const pendingExpenseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of pendingQueue) {
      if (q.type === "ADD_EXPENSE") ids.add(q.tempId);
      if (q.type === "UPDATE_EXPENSE") ids.add(q.expenseId);
    }
    return ids;
  }, [pendingQueue]);

  const recentExpenses = useMemo(() => {
    return expenses
      .filter((e) => accessibleGroupIds.has(e.groupId))
      .slice()
      .sort((a, b) => {
        const ka = a.createdAt || a.date;
        const kb = b.createdAt || b.date;
        return ka < kb ? 1 : ka > kb ? -1 : 0;
      })
      .slice(0, 5);
  }, [expenses, accessibleGroupIds]);

  const personById = (id: string) => people.find((p) => p.id === id);
  const groupById = (id: string) => groups.find((g) => g.id === id);

  if (recentExpenses.length === 0) return null;

  return (
    <section aria-label="Recent expenses" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-headline-md font-semibold text-light-on-surface">
          Recent expenses
        </h2>
        <button
          type="button"
          onClick={() => setActiveNav("activity", null)}
          className="-mr-2 min-h-tap md:min-h-control-sm px-2 rounded-md inline-flex items-center gap-1 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <span>View all</span>
          <Icon name="chevron_right" size={16} />
        </button>
      </div>

      <Card variant="elevated" padding="none" className="divide-y divide-warm-stone overflow-hidden">
        {recentExpenses.map((e, idx) => {
          const impact = currentUserId
            ? getUserImpactOnExpense(e, currentUserId)
            : 0;
          const payer = personById(e.paidBy);
          const payerLabel =
            e.paidBy === currentUserId
              ? "You"
              : payer?.name.split(" ")[0] ?? "?";
          const grp = groupById(e.groupId);
          const isPendingSync =
            e.id.startsWith("offline_") || pendingExpenseIds.has(e.id);
          const catMeta = CATEGORY_META[e.category] ?? CATEGORY_META.other;

          return (
            <motion.button
              key={e.id}
              type="button"
              initial={idx < 6 ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={
                idx < 6
                  ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                  : undefined
              }
              onClick={() =>
                onInspectExpense
                  ? onInspectExpense(e)
                  : setActiveNav("group", e.groupId)
              }
              className="w-full text-left px-3.5 py-3 sm:p-4 flex items-center justify-between gap-3 hover:bg-alabaster/60 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-obsidian"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${catMeta.tintClass}`}
                >
                  <CategoryGlyph
                    category={e.category}
                    size={18}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-title-md font-semibold text-light-on-surface truncate">
                    {e.title}
                  </p>
                  <p className="text-body-sm text-light-on-surface-muted truncate">
                    {formatShortDate(e.date)} · {grp?.name ? `${grp.name} · ` : ""}
                    {payerLabel} paid{" "}
                    <span>{formatINR(e.amount)}</span>
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                {isPendingSync ? (
                  <StatusTag tone="amber">Syncing</StatusTag>
                ) : !isActiveExpense(e) ? (
                  <StatusTag tone={expenseStatusOf(e) === "rejected" ? "coral" : "amber"}>
                    {expenseStatusOf(e) === "rejected" ? "Rejected" : "Pending"}
                  </StatusTag>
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
      </Card>
    </section>
  );
}
