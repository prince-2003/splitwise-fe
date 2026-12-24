import { useState } from "react";
import { formatINR } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import type { Expense, Group, NoticeKind, PaymentNudge } from "@/domain/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";

const COLLAPSED_ROWS = 3;

const TEXT: Record<NoticeKind, (title: string) => string> = {
  expense_added: (title) => `added ${title}`,
  expense_edited: (title) => `changed ${title}`,
  expense_deleted: (title) => `deleted ${title}`,
  payment_voided: () => "undid one of your payments",
};

/** Unread notices about expenses and payments that involve the viewer and that someone else changed. */
export function ChangeNotices({
  notices,
  expenses,
  groupById,
  onInspectExpense,
}: {
  notices: PaymentNudge[];
  expenses: Expense[];
  groupById: (id: string) => Group | undefined;
  onInspectExpense?: (expense: Expense) => void;
}) {
  const markNudgeRead = useAppStore((s) => s.markNudgeRead);
  const [showAll, setShowAll] = useState(false);
  if (notices.length === 0) return null;
  const visible = showAll ? notices : notices.slice(0, COLLAPSED_ROWS);

  return (
    <section aria-label="Updates" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-label-sm font-semibold text-light-on-surface-muted">
          Updates
        </h2>
        {notices.length > 1 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => notices.forEach((n) => void markNudgeRead(n.id))}
          >
            Dismiss all
          </Button>
        )}
      </div>
      <Card variant="elevated" padding="none">
        <ul className="divide-y divide-warm-stone">
          {visible.map((n) => {
            const title = n.expenseTitle || (n.kind === "payment_voided" ? "a payment" : "an expense");
            const expense = expenses.find((e) => e.id === n.expenseId);
            const groupName = n.groupName || groupById(n.groupId)?.name;
            return (
              <li key={n.id} className="flex items-center gap-2 px-3.5 py-2.5 sm:px-4 min-w-0">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-body-sm font-semibold text-light-on-surface">
                    {(n.fromName || "Someone").split(" ")[0]} {TEXT[n.kind!](title)}
                  </p>
                  <p className="truncate text-body-sm text-light-on-surface-muted">
                    {formatINR(n.amount)}
                    {groupName ? ` · ${groupName}` : ""}
                  </p>
                </div>
                {expense && onInspectExpense && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                    aria-label={`View ${title}`}
                    onClick={() => {
                      void markNudgeRead(n.id);
                      onInspectExpense(expense);
                    }}
                  >
                    View
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  aria-label={`Dismiss update about ${title}`}
                  onClick={() => void markNudgeRead(n.id)}
                >
                  Dismiss
                </Button>
              </li>
            );
          })}
        </ul>
      </Card>
      {notices.length > COLLAPSED_ROWS && (
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? "Show less" : `Show all (${notices.length})`}
        </Button>
      )}
    </section>
  );
}
