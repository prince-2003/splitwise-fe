import { motion } from "motion/react";
import {
  expenseStatusOf,
  getUserImpactOnExpense,
  isActiveExpense,
} from "@/domain/ledger/balances";
import { formatINR } from "@/domain/ledger/format";
import { ExpenseStatusBadge } from "@/features/expenses/ExpenseConfirmation";
import { useAppStore } from "@/store";
import type { Expense, Group, Person } from "@/domain/types";
import { CurrencyText } from "@/components/CurrencyText";
import { StatusTag } from "@/components/StatusTag";
import { CategoryGlyph } from "@/components/Icon";
import { rowMotionProps } from "@/components/motion";

interface ExpenseItemProps {
  expense: Expense;
  people: Person[];
  group: Group | undefined;
  currentUserId: string;
  index: number;
  listReady: boolean;
  animateLayout: boolean;
  isPendingSync: boolean;
  onInspectExpense?: (expense: Expense) => void;
}

export function ExpenseItem({
  expense: e,
  people,
  group: grp,
  currentUserId,
  index: idx,
  listReady,
  animateLayout,
  isPendingSync,
  onInspectExpense,
}: ExpenseItemProps) {
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const personById = (id: string) => people.find((p) => p.id === id);
  const impact = currentUserId
    ? getUserImpactOnExpense(e, currentUserId)
    : 0;
  const payerName =
    e.paidBy === currentUserId
      ? "You"
      : personById(e.paidBy)?.name.split(" ")[0] ?? "?";
  const expenseIsActive = isActiveExpense(e);

  return (
    <motion.button
      data-expense-status={expenseStatusOf(e)}
      type="button"
      {...rowMotionProps(idx, listReady, animateLayout)}
      onClick={() =>
        onInspectExpense
          ? onInspectExpense(e)
          : setActiveNav("group", e.groupId)
      }
      className="w-full text-left px-3.5 py-3 sm:px-4 flex items-center justify-between gap-3 hover:bg-alabaster/60 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-obsidian"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-light-surface-subtle flex items-center justify-center shrink-0">
          <CategoryGlyph
            category={e.category}
            size={18}
            className="text-light-on-surface"
          />
        </div>
        <div className="min-w-0">
          <p className="text-title-md font-semibold text-light-on-surface truncate">
            {e.title}
          </p>
          <p className="text-body-sm text-light-on-surface-muted truncate">
            {grp ? `${grp.name} · ` : ""}
            {payerName} paid{" "}
            <span>{formatINR(e.amount)}</span>
          </p>
        </div>
      </div>

      <div className="text-right shrink-0">
        {isPendingSync ? (
          <StatusTag tone="amber">Syncing</StatusTag>
        ) : !expenseIsActive ? (
          <ExpenseStatusBadge
            expense={e}
            people={people}
            currentUserId={currentUserId}
          />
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
}
