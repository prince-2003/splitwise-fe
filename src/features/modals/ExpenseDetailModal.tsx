import { useEffect, useState } from "react";
import { CATEGORY_META } from "@/core/categories";
import {
  formatINR,
  formatShortDate,
  getUserImpactOnExpense,
} from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import type { Expense } from "@/core/types";
import { useSplitrData } from "@/hooks/useSplitrData";
import { Badge } from "@/ui/Badge";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { CategoryGlyph, Icon } from "@/ui/Icon";

export interface ExpenseDetailModalProps {
  expense: Expense | null;
  onClose: () => void;
  onEdit: (expense: Expense) => void;
  onOpenInGroup: (expense: Expense) => void;
}

export function ExpenseDetailModal({
  expense,
  onClose,
  onEdit,
  onOpenInGroup,
}: ExpenseDetailModalProps) {
  const { currentUser, tokens, pendingQueue, deleteExpense } = useAppStore();
  const { groups, people } = useSplitrData();

  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setDeleting(false);
  }, [expense?.id]);

  const currentUserId = currentUser?.id ?? "";
  const group = expense
    ? groups.find((g) => g.id === expense.groupId)
    : undefined;
  const meta = expense
    ? (CATEGORY_META[expense.category] ?? CATEGORY_META.other)
    : CATEGORY_META.other;

  const isPendingSync = Boolean(
    expense &&
      (expense.id.startsWith("offline_") ||
        pendingQueue.some(
          (q) =>
            (q.type === "ADD_EXPENSE" && q.tempId === expense.id) ||
            ((q.type === "UPDATE_EXPENSE" || q.type === "DELETE_EXPENSE") &&
              q.expenseId === expense.id)
        ))
  );

  const canMutate = Boolean(
    expense &&
      currentUserId &&
      expense.paidBy === currentUserId &&
      isTokenForUser(tokens[expense.groupId], currentUserId, true)
  );

  const payerName = expense
    ? expense.paidBy === currentUserId
      ? "You"
      : people.find((p) => p.id === expense.paidBy)?.name || "Member"
    : "";

  const impact =
    expense && currentUserId
      ? getUserImpactOnExpense(expense, currentUserId)
      : 0;
  const isSettled = Math.abs(impact) < 0.01;

  const handleDelete = async () => {
    if (!expense || deleting) return;
    setDeleting(true);
    try {
      await deleteExpense(expense.groupId, expense.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={!!expense}
      onClose={onClose}
      title="Expense details"
      maxWidthClass="md:max-w-[500px]"
    >
      {expense && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Header summary with circular category badge */}
          <div className="bg-alabaster border border-warm-stone rounded-xl p-4 flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${meta.tintClass}`}
            >
              <CategoryGlyph category={expense.category} size={20} />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-title-md text-light-on-surface font-semibold break-words">
                  {expense.title}
                </h3>
                <CurrencyText
                  amount={expense.amount}
                  className="text-mono-lg font-semibold text-light-on-surface shrink-0"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-body-sm text-light-on-surface-muted">
                  {formatShortDate(expense.date || expense.createdAt)}
                </span>
                {group?.name && (
                  <Badge variant="outline" size="sm">
                    {group.name}
                  </Badge>
                )}
                {isPendingSync && (
                  <Badge variant="amber" size="sm" dot>
                    Pending sync
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {/* Net Impact & Payer */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-alabaster border border-warm-stone rounded-xl px-3.5 py-3">
              <span className="block text-label-sm text-light-on-surface-muted">
                Your net impact
              </span>
              <span
                className={`block mt-0.5 tabular-mono text-mono-md font-semibold ${
                  isSettled
                    ? "text-light-on-surface-muted"
                    : impact > 0
                      ? "text-light-success"
                      : "text-light-error"
                }`}
              >
                {isSettled ? "Settled" : formatINR(impact, true)}
              </span>
            </div>

            <div className="bg-alabaster border border-warm-stone rounded-xl px-3.5 py-3 min-w-0">
              <span className="block text-label-sm text-light-on-surface-muted">
                Paid by
              </span>
              <span className="block mt-0.5 text-title-md text-light-on-surface font-semibold truncate">
                {payerName}
              </span>
            </div>
          </div>

          {/* Complete per-member split chips */}
          <div className="space-y-2">
            <span className="block text-label-sm text-light-on-surface-muted">
              Split breakdown ({expense.splits.length})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {expense.splits.map((s) => {
                const member = people.find((p) => p.id === s.personId);
                const displayName =
                  s.personId === currentUserId
                    ? "You"
                    : s.name || member?.name.split(" ")[0] || "Member";
                const isPayer = s.personId === expense.paidBy;

                return (
                  <span
                    key={s.personId}
                    className="inline-flex items-center gap-1.5 bg-alabaster border border-warm-stone rounded-full px-3 py-1 text-[12px] text-light-on-surface tabular-mono max-w-full"
                  >
                    <span className="font-sans font-medium truncate max-w-[140px]">
                      {displayName}
                      {isPayer && (
                        <span className="ml-1 text-light-on-surface-muted font-normal">
                          (paid)
                        </span>
                      )}
                    </span>
                    <span className="font-semibold shrink-0">
                      {formatINR(s.share)}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-warm-stone">
            {canMutate ? (
              <div className="flex items-center gap-2">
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
                  confirmLabel="Confirm Delete"
                  cancelLabel="Cancel"
                  variant="danger"
                  busy={deleting}
                  busyLabel="Deleting..."
                  ariaLabel={`Delete ${expense.title}`}
                  onConfirm={handleDelete}
                />
              </div>
            ) : (
              <div />
            )}

            <Button
              variant="primary"
              size="sm"
              disabled={deleting}
              onClick={() => onOpenInGroup(expense)}
            >
              <span>Open in Group</span>
              <Icon name="arrow_forward" size={15} />
            </Button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
