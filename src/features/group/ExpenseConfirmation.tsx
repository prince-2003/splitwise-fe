import { useState } from "react";
import { expenseStatusOf } from "@/core/ledger";
import { useAppStore } from "@/core/store";
import type { Expense, Person } from "@/core/types";
import {
  isAwaitingMyConfirmation,
  pendingStatusLabel,
  rejectedStatusLabel,
} from "@/features/group/expenseConfirmationLabels";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";

/** Header badge for pending / rejected expenses (renders nothing for active ones). */
export function ExpenseStatusBadge({
  expense,
  people,
  currentUserId,
}: {
  expense: Expense;
  people: Person[];
  currentUserId: string;
}) {
  const status = expenseStatusOf(expense);
  if (status === "pending") {
    return (
      <Badge variant="amber" size="sm" dot>
        {pendingStatusLabel(expense, people, currentUserId)}
      </Badge>
    );
  }
  if (status === "rejected") {
    return (
      <Badge variant="coral" size="sm">
        {rejectedStatusLabel(expense, people, currentUserId)}
      </Badge>
    );
  }
  return null;
}

/**
 * Explains why a pending/rejected expense doesn't count yet and lets a named payer
 * confirm or reject it. Renders nothing for active expenses.
 */
export function ExpenseConfirmationPanel({
  expense,
  people,
  currentUserId,
  canAct,
  isCreator,
}: {
  expense: Expense;
  people: Person[];
  currentUserId: string;
  /** Has a write-capable device key, group not archived, not pending sync. */
  canAct: boolean;
  isCreator: boolean;
}) {
  const confirmExpense = useAppStore((s) => s.confirmExpense);
  const rejectExpense = useAppStore((s) => s.rejectExpense);
  const pushToast = useAppStore((s) => s.pushToast);
  const [busy, setBusy] = useState<"confirm" | "reject" | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  const status = expenseStatusOf(expense);
  if (status === "active") return null;

  const awaitingMe = canAct && isAwaitingMyConfirmation(expense, currentUserId);

  const run = async (kind: "confirm" | "reject") => {
    if (busy) return;
    setBusy(kind);
    try {
      if (kind === "confirm") {
        await confirmExpense(expense.groupId, expense.id, expense.version);
      } else {
        await rejectExpense(expense.groupId, expense.id, reason, expense.version);
        setRejectOpen(false);
        setReason("");
      }
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : kind === "confirm"
            ? "Could not confirm expense"
            : "Could not reject expense",
        "error"
      );
    } finally {
      setBusy(null);
    }
  };

  if (status === "rejected") {
    return (
      <div
        data-testid="expense-rejected-panel"
        className="bg-coral-tint/60 border border-coral/25 rounded-lg px-3 py-2 text-body-sm text-on-coral-tint space-y-0.5"
      >
        <p className="font-semibold">
          {rejectedStatusLabel(expense, people, currentUserId)} — it doesn't affect balances.
        </p>
        {expense.rejectedReason && <p className="break-words">“{expense.rejectedReason}”</p>}
        {isCreator && (
          <p>Edit it to fix the payer or amount, or delete it.</p>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="expense-pending-panel"
      className="bg-amber-tint border border-amber/30 rounded-lg px-3 py-2.5 space-y-2"
    >
      <p className="text-body-sm text-light-on-surface">
        <span className="font-semibold">
          {pendingStatusLabel(expense, people, currentUserId)}.
        </span>{" "}
        {awaitingMe
          ? "You're listed as the payer — confirm if you paid this, or reject it."
          : "It won't affect balances until then."}
      </p>

      {awaitingMe && !rejectOpen && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            loading={busy === "confirm"}
            loadingText="Confirming..."
            disabled={busy !== null}
            onClick={() => void run("confirm")}
          >
            <Icon name="check_circle" size={15} />
            <span>Confirm</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy !== null}
            onClick={() => setRejectOpen(true)}
          >
            <Icon name="close" size={15} />
            <span>Reject</span>
          </Button>
        </div>
      )}

      {awaitingMe && rejectOpen && (
        <div className="space-y-2">
          <label
            htmlFor={`reject-reason-${expense.id}`}
            className="block text-label-sm font-semibold text-light-on-surface"
          >
            Reason (optional)
          </label>
          <input
            id={`reject-reason-${expense.id}`}
            type="text"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. I didn't pay for this"
            className="min-h-[40px] w-full px-3 rounded-lg bg-light-surface-card border border-light-outline-input text-body-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian"
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => {
                setRejectOpen(false);
                setReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={busy === "reject"}
              loadingText="Rejecting..."
              onClick={() => void run("reject")}
            >
              Reject expense
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
