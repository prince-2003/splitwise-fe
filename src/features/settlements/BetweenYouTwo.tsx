import { useState } from "react";
import { expensesBetween } from "@/domain/ledger/breakdown";
import { formatINR, formatShortDate } from "@/domain/ledger/format";
import type { Expense, Group, Person } from "@/domain/types";
import { Button } from "@/components/Button";
import { CategoryAvatar } from "@/components/Icon";

const FIRST = 5;

interface BetweenYouTwoProps {
  /** Expenses of the groups you share. */
  expenses: Expense[];
  groups: Group[];
  currentUserId: string;
  friend: Person;
  onInspectExpense?: (expense: Expense) => void;
}

/** What passed between the two of you, expense by expense. For reference: no total, nothing to settle. */
export function BetweenYouTwo({ expenses, groups, currentUserId, friend, onInspectExpense }: BetweenYouTwoProps) {
  const [all, setAll] = useState(false);
  const items = expensesBetween(expenses, currentUserId, friend.id);
  if (items.length === 0) return null;
  const name = friend.name.split(" ")[0];
  // The group name only helps when the rows come from more than one.
  const severalGroups = new Set(items.map((i) => i.expense.groupId)).size > 1;

  return (
    <section aria-label={`Between you and ${name}`} className="space-y-2">
      <h3 className="text-label-sm font-semibold text-light-on-surface-muted">Between you and {name}</h3>
      <ul className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone overflow-hidden">
        {(all ? items : items.slice(0, FIRST)).map(({ expense, youPaid, share }) => {
          const group = groups.find((g) => g.id === expense.groupId);
          return (
            <li key={expense.id}>
              <button
                type="button"
                disabled={!onInspectExpense}
                onClick={() => onInspectExpense?.(expense)}
                className="w-full min-h-tap-lg text-left px-3 py-2.5 flex items-center justify-between gap-2.5 enabled:cursor-pointer enabled:hover:bg-alabaster/70 transition-colors"
              >
                <CategoryAvatar category={expense.category} />
                <span className="min-w-0 flex-1">
                  <span className="block text-body-sm font-semibold text-light-on-surface truncate">{expense.title}</span>
                  <span className="block text-caption text-light-on-surface-muted truncate">
                    {youPaid ? "You paid" : `${name} paid`} · {formatShortDate(expense.date)}
                    {severalGroups && group?.name ? ` · ${group.name}` : ""}
                  </span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-mono-sm text-light-on-surface">{formatINR(share)}</span>
                  <span className="block text-caption text-light-on-surface-muted">
                    {youPaid ? `${name}'s share` : "your share"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!all && items.length > FIRST && (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)} className="w-full">
          Show all {items.length}
        </Button>
      )}
      <p className="px-0.5 text-label-sm text-light-on-surface-muted">
        History only. Pay from each group's suggested payments.
      </p>
    </section>
  );
}
