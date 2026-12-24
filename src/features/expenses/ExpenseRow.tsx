import { useState } from "react";
import { motion } from "motion/react";
import {
  expenseStatusOf,
  getUserImpactOnExpense,
  isExpenseLocked,
} from "@/domain/ledger/balances";
import { formatINR, formatShortDate } from "@/domain/ledger/format";
import type { Expense, Person } from "@/domain/types";
import {
  ExpenseConfirmationPanel,
  ExpenseStatusBadge,
} from "@/features/expenses/ExpenseConfirmation";
import { Button } from "@/components/Button";
import { ConfirmAction } from "@/components/ConfirmAction";
import { CurrencyText } from "@/components/CurrencyText";
import { CategoryGlyph, Icon } from "@/components/Icon";
import { rowMotionProps } from "@/components/motion";
import { StatusTag } from "@/components/StatusTag";

export interface ExpenseRowProps {
  expense: Expense;
  people: Person[];
  /** The group's current members; used to lock expenses involving someone who left. */
  memberIds: string[];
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
  /** Opens the expense detail sheet (flag / resolve disputes). */
  onInspect: (expense: Expense) => void;
}

/**
 * Expandable Stitch ledger row for a single group expense, with per-member
 * split breakdown chips and owner-gated Edit / 2-step Confirm delete actions.
 */
export function ExpenseRow({
  expense,
  people,
  memberIds,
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
  onInspect,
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
  const locked = isExpenseLocked(expense, memberIds, people);
  const canMutate =
    !locked &&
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
  // Same rule as ExpenseDetailModal, which holds the flag form and the button to clear a flag.
  const canFlag =
    !locked && !isCreator && !isInactive && hasWriteAccess && !isArchived && !isPendingSync;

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
            ? `bg-light-surface-card border-dashed ${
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
        className="w-full text-left px-3.5 py-3 sm:px-4 rounded-xl flex items-center justify-between gap-3 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <div className="flex flex-1 basis-0 items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-light-surface-subtle flex items-center justify-center shrink-0">
            <CategoryGlyph
              category={expense.category}
              size={18}
              className="text-light-on-surface"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-title-md font-semibold text-light-on-surface truncate min-w-0">
                {expense.title}
              </h3>
              {groupName && (
                <span className="hidden sm:inline text-label-sm text-light-on-surface-muted truncate shrink">
                  {groupName}
                </span>
              )}
            </div>
            <p className="text-body-sm text-light-on-surface-muted truncate mt-0.5">
              {formatShortDate(expense.date)} · {payerLabel} paid{" "}
              <span>{formatINR(expense.amount)}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right whitespace-nowrap flex flex-col items-end gap-0.5">
            {isPendingSync ? (
              <StatusTag tone="amber">Syncing</StatusTag>
            ) : isInactive ? (
              <ExpenseStatusBadge
                expense={expense}
                people={people}
                currentUserId={currentUserId}
              />
            ) : isSettled ? (
              <span className="text-mono-md text-light-on-surface-muted">
                <span aria-hidden="true">—</span>
                <span className="sr-only">No change for you</span>
              </span>
            ) : (
              <CurrencyText
                amount={impact}
                showSign
                semantic
                className="text-mono-md font-semibold"
              />
            )}
            {isDisputed && <StatusTag tone="coral">Disputed</StatusTag>}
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
          <div className="px-3.5 sm:px-4 py-3 border-t border-warm-stone flex flex-col gap-3">
            <ExpenseConfirmationPanel
              expense={expense}
              people={people}
              currentUserId={currentUserId}
              canAct={hasWriteAccess && !isArchived && !isPendingSync}
              isCreator={isCreator}
            />
            {(expense.notes || creatorLabel) && (
              <div className="space-y-1">
                {expense.notes && (
                  <p className="text-body-sm text-light-on-surface whitespace-pre-wrap break-words">
                    {expense.notes}
                  </p>
                )}
                {creatorLabel && (
                  <p className="text-label-sm text-light-on-surface-muted">
                    Added by {creatorLabel}
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                {expense.splits.map((s, i) => {
                  const member = people.find((p) => p.id === s.personId);
                  const displayName =
                    s.personId === currentUserId
                      ? "You"
                      : s.name || member?.name.split(" ")[0] || "?";
                  const isPayer = s.personId === expense.paidBy;

                  return (
                    <span
                      key={`${s.personId}-${i}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-subtle text-mono-sm text-light-on-surface shrink-0 max-w-full"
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
              {locked && (
                <p className="w-full text-label-sm text-light-on-surface-muted">
                  Locked. Involves someone who left or deleted their account.
                </p>
              )}
              {(canFlag || isDisputed) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onInspect(expense)}
                >
                  <Icon name="flag" size={14} />
                  <span>{isDisputed ? "Review flags" : "Flag"}</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.article>
  );
}
