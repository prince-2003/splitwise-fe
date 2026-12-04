import {
  formatINR,
  formatShortDate,
  getUserImpactOnExpense,
} from "@/core/ledger";
import type { Expense, Person } from "@/core/types";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { CategoryGlyph, Icon } from "@/ui/Icon";

export interface ExpenseRowProps {
  expense: Expense;
  people: Person[];
  currentUserId: string;
  isExpanded: boolean;
  onToggle: () => void;
  isPendingSync: boolean;
  hasWriteAccess: boolean;
  groupName?: string;
  onEdit: (expense: Expense) => void;
  onDelete: (groupId: string, expenseId: string) => void | Promise<void>;
}

/**
 * Expandable Stitch ledger row for a single group expense, with per-member
 * split breakdown chips and owner-gated Edit / 2-step Confirm Delete actions.
 */
export function ExpenseRow({
  expense,
  people,
  currentUserId,
  isExpanded,
  onToggle,
  isPendingSync,
  hasWriteAccess,
  groupName,
  onEdit,
  onDelete,
}: ExpenseRowProps) {
  const payer = people.find((p) => p.id === expense.paidBy);
  const payerLabel =
    expense.paidBy === currentUserId
      ? "You"
      : payer?.name.split(" ")[0] ?? "?";

  const impact = currentUserId
    ? getUserImpactOnExpense(expense, currentUserId)
    : 0;
  const isSettled = Math.abs(impact) < 0.01;
  const canMutate =
    Boolean(currentUserId) &&
    expense.paidBy === currentUserId &&
    hasWriteAccess;

  const memberCount = expense.splits.length;

  return (
    <article
      className={`bg-light-surface-card rounded-xl transition-colors ${
        isExpanded
          ? "border border-obsidian"
          : "border border-warm-stone hover:border-light-outline-strong"
      }`}
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={onToggle}
        className="w-full text-left p-4 flex items-center justify-between gap-3 cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center shrink-0">
            <CategoryGlyph
              category={expense.category}
              size={20}
              className="text-light-on-surface"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-title-md font-semibold text-light-on-surface truncate">
                {expense.title}
              </h3>
              {isPendingSync && (
                <Badge variant="amber" dot size="sm">
                  Pending sync
                </Badge>
              )}
              {groupName && (
                <Badge variant="outline" size="sm">
                  {groupName}
                </Badge>
              )}
            </div>
            <p className="text-body-sm text-light-on-surface-muted truncate mt-0.5">
              {formatShortDate(expense.date)} • Paid by {payerLabel} •{" "}
              {memberCount} {memberCount === 1 ? "member" : "members"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="text-right">
            {isSettled ? (
              <span className="text-mono-md font-semibold text-light-success block">
                Settled
              </span>
            ) : (
              <CurrencyText
                amount={impact}
                showSign
                semantic
                className="text-mono-md font-semibold block"
              />
            )}
            <span className="tabular-mono text-mono-sm text-light-on-surface-muted block mt-0.5">
              Total {formatINR(expense.amount)}
            </span>
          </div>

          <Icon
            name={isExpanded ? "expand_less" : "expand_more"}
            size={18}
            className="text-light-on-surface-muted shrink-0"
          />
        </div>
      </button>

      {isExpanded && (
        <div className="px-4 pb-4 pt-3 border-t border-warm-stone flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {expense.splits.map((s) => {
                const member = people.find((p) => p.id === s.personId);
                const displayName =
                  s.personId === currentUserId
                    ? "You"
                    : s.name || member?.name.split(" ")[0] || "?";
                const isPayer = s.personId === expense.paidBy;

                return (
                  <span
                    key={s.personId}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-alabaster border border-warm-stone text-mono-sm text-light-on-surface tabular-mono"
                  >
                    <span className="font-sans font-medium">
                      {displayName}
                      {isPayer && (
                        <span className="ml-1 text-light-on-surface-muted font-normal">
                          (paid)
                        </span>
                      )}
                    </span>
                    <span className="font-semibold">{formatINR(s.share)}</span>
                  </span>
                );
              })}
            </div>

            {canMutate && (
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onEdit(expense)}
                >
                  <Icon name="edit" size={15} />
                  <span>Edit</span>
                </Button>

                <ConfirmAction
                  idleLabel={
                    <>
                      <Icon name="delete" size={15} />
                      <span>Delete</span>
                    </>
                  }
                  confirmLabel="Confirm Delete"
                  cancelLabel="Cancel"
                  variant="danger"
                  ariaLabel={`Delete ${expense.title}`}
                  onConfirm={() => onDelete(expense.groupId, expense.id)}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
