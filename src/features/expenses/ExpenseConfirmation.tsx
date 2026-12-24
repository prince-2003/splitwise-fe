import { useState } from "react";
import { expenseStatusOf } from "@/domain/ledger/balances";
import { useAppStore } from "@/store";
import type { Expense, Person } from "@/domain/types";
import {
  isAwaitingMyConfirmation,
  pendingStatusLabel,
  rejectedStatusLabel,
} from "@/features/expenses/expenseConfirmationLabels";
import { StatusTag } from "@/components/StatusTag";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";

/**
 * Short status marker for pending / rejected expenses (nothing for active ones).
 * The full "waiting for …" sentence lives in the title tooltip and the
 * expanded confirmation panel.
 */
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
    const full = pendingStatusLabel(expense, people, currentUserId);
    return (
      <StatusTag tone="amber" title={full}>
        {isAwaitingMyConfirmation(expense, currentUserId) ? "Awaiting you" : "Pending"}
        <span className="sr-only">: {full}</span>
      </StatusTag>
    );
  }
  if (status === "rejected") {
    const full = rejectedStatusLabel(expense, people, currentUserId);
    return (
      <StatusTag tone="coral" title={full}>
        Rejected
        <span className="sr-only">: {full}</span>
      </StatusTag>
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
        className="bg-coral-tint rounded-lg px-3 py-2 text-body-sm text-on-coral-tint space-y-0.5"
      >
        <p className="font-semibold">
          {rejectedStatusLabel(expense, people, currentUserId)}. Not counted.
        </p>
        {expense.rejectedReason && <p className="break-words">“{expense.rejectedReason}”</p>}
        {isCreator && (
          <p>Edit or delete it.</p>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="expense-pending-panel"
      className="bg-amber-tint rounded-lg px-3 py-2.5 space-y-2"
    >
      <p className="text-body-sm text-light-on-surface">
        <span className="font-semibold">
          {pendingStatusLabel(expense, people, currentUserId)}.
        </span>{" "}
        {awaitingMe ? "Did you pay this?" : "Not counted until then."}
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
            className="min-h-control w-full px-3 rounded-lg bg-light-surface-card border border-light-outline-input text-body-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian"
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
