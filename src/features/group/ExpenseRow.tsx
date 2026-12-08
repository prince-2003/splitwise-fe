import { useState } from "react";
import { motion } from "motion/react";
import {
  expenseStatusOf,
  formatINR,
  formatShortDate,
  getUserImpactOnExpense,
} from "@/core/ledger";
import type { Expense, Person } from "@/core/types";
import {
  ExpenseConfirmationPanel,
  ExpenseStatusBadge,
} from "@/features/group/ExpenseConfirmation";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { CategoryGlyph, Icon } from "@/ui/Icon";
import { rowMotionProps } from "@/ui/motion";

export interface ExpenseRowProps {
  expense: Expense;
  people: Person[];
  currentUserId: string;
  isExpanded: boolean;
  onToggle: () => void;
  isPendingSync: boolean;
  isRecentlySynced?: boolean;
  index?: number;
  /** True once the list has painted, so later additions fade in unstaggered. */
  listReady?: boolean;
  /** Animate position changes (skipped for very long lists). */
  animateLayout?: boolean;
  hasWriteAccess: boolean;
  isArchived?: boolean;
  groupName?: string;
  onEdit: (expense: Expense) => void;
  onDelete: (groupId: string, expenseId: string) => void | Promise<void>;
}

/**
 * Expandable Stitch ledger row for a single group expense, with per-member
 * split breakdown chips and owner-gated Edit / 2-step Confirm delete actions.
 */
export function ExpenseRow({
  expense,
  people,
  currentUserId,
  isExpanded,
  onToggle,
  isPendingSync,
  isRecentlySynced = false,
  index = 0,
  listReady = false,
  animateLayout = false,
  hasWriteAccess,
  isArchived = false,
  groupName,
  onEdit,
  onDelete,
}: ExpenseRowProps) {
  const [deleting, setDeleting] = useState(false);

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
    (expense.createdBy || expense.paidBy) === currentUserId &&
    hasWriteAccess &&
    !isArchived;

  const creatorLabel =
    expense.createdBy && expense.createdBy !== expense.paidBy
      ? expense.createdBy === currentUserId
        ? "You"
        : (
            expense.createdByName ||
            people.find((p) => p.id === expense.createdBy)?.name ||
            "Member"
          ).split(" ")[0]
      : null;
  const isDisputed = Boolean(expense.disputes && expense.disputes.length > 0);
  // Pending/rejected expenses don't move balances: render them muted with a dashed border.
  const status = expenseStatusOf(expense);
  const isInactive = status !== "active";
  const isCreator =
    Boolean(currentUserId) && (expense.createdBy || expense.paidBy) === currentUserId;

  const memberCount = expense.splits.length;

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDelete(expense.groupId, expense.id);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <motion.article
      data-expense-id={expense.id}
      {...rowMotionProps(index, listReady, animateLayout)}
      data-expense-status={status}
      className={`rounded-xl border transition-colors duration-300 ${
        isRecentlySynced
          ? "bg-emerald-tint/25 border-emerald/50"
          : isInactive
            ? `bg-alabaster border-dashed ${
                isExpanded ? "border-obsidian" : "border-light-outline-strong"
              }`
            : isExpanded
              ? "bg-light-surface-card border-obsidian"
              : "bg-light-surface-card border-warm-stone hover:border-light-outline-strong"
      }`}
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={onToggle}
        className="w-full text-left p-3 sm:p-4 rounded-xl flex items-center justify-between gap-2 sm:gap-3 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <div className="flex flex-1 basis-0 items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center shrink-0">
            <CategoryGlyph
              category={expense.category}
              size={20}
              className="text-light-on-surface"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap min-w-0 max-w-full">
              <h3 className="text-title-md font-semibold text-light-on-surface line-clamp-2 break-words min-w-0 max-w-full">
                {expense.title}
              </h3>
              {isPendingSync && (
                <Badge variant="amber" dot size="sm">
                  Pending sync
                </Badge>
              )}
              <ExpenseStatusBadge
                expense={expense}
                people={people}
                currentUserId={currentUserId}
              />
              {isDisputed && (
                <Badge variant="coral" size="sm">
                  Disputed
                </Badge>
              )}
              {groupName && (
                <Badge variant="outline" size="sm">
                  {groupName}
                </Badge>
              )}
            </div>
            <p className="text-body-sm text-light-on-surface-muted sm:truncate mt-0.5">
              {formatShortDate(expense.date)} • Paid by {payerLabel}
              {creatorLabel ? ` • Added by ${creatorLabel}` : ""} •{" "}
              {memberCount} {memberCount === 1 ? "member" : "members"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right whitespace-nowrap">
            {isInactive ? (
              <span className="text-label-sm font-semibold text-light-on-surface-muted block">
                {status === "pending" ? "Not counted yet" : "Not counted"}
              </span>
            ) : isSettled ? (
              <span className="text-label-sm font-semibold text-light-success block">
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

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
          isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
        aria-hidden={!isExpanded}
      >
        <div className="min-h-0 overflow-hidden" inert={!isExpanded}>
          <div className="px-3 sm:px-4 py-3 sm:py-4 border-t border-warm-stone flex flex-col gap-3">
            <ExpenseConfirmationPanel
              expense={expense}
              people={people}
              currentUserId={currentUserId}
              canAct={hasWriteAccess && !isArchived && !isPendingSync}
              isCreator={isCreator}
            />
            {expense.notes && (
              <div className="bg-alabaster border border-warm-stone rounded-lg px-3 py-2 text-body-sm text-light-on-surface whitespace-pre-wrap break-words">
                <span className="text-label-sm font-semibold text-light-on-surface-muted mr-1.5">
                  Note:
                </span>
                {expense.notes}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-alabaster border border-warm-stone text-mono-sm text-light-on-surface tabular-mono shrink-0 max-w-full"
                    >
                      <span className="font-sans font-medium truncate max-w-[120px] sm:max-w-[160px]">
                        {displayName}
                        {isPayer && (
                          <span className="ml-1 text-light-on-surface-muted font-normal">
                            (paid)
                          </span>
                        )}
                      </span>
                      <span className="font-semibold shrink-0">{formatINR(s.share)}</span>
                    </span>
                  );
                })}
              </div>

              {canMutate && (
                <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={deleting}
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
                    confirmLabel="Confirm delete"
                    cancelLabel="Cancel"
                    variant="danger"
                    busy={deleting}
                    busyLabel="Deleting..."
                    ariaLabel={`Delete ${expense.title}`}
                    onConfirm={handleDelete}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.article>
  );
}
