import { formatINR } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import type { DebtEdge, Group, PaymentNudge, Person } from "@/domain/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";

interface PaymentRemindersProps {
  reminders: PaymentNudge[];
  currentDebtByNudge: Map<string, number | null>;
  awaitingNudgeIds: ReadonlySet<string>;
  people: Person[];
  groupById: (id: string) => Group | undefined;
  currentUserId: string;
  onSettleEdge?: (edge: DebtEdge, groupId: string) => void;
}

export function PaymentReminders({
  reminders: incomingReminders,
  currentDebtByNudge,
  awaitingNudgeIds,
  people,
  groupById,
  currentUserId,
  onSettleEdge,
}: PaymentRemindersProps) {
  const markNudgeRead = useAppStore((s) => s.markNudgeRead);
  const personById = (id: string) => people.find((p) => p.id === id);

  return (
    <section aria-label="Payment reminders" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-label-sm font-semibold text-light-on-surface-muted">
          Reminders
        </h2>
      </div>
      <div className="space-y-2">
        {incomingReminders.map((nudge) => {
          const senderName =
            nudge.fromName ||
            personById(nudge.from)?.name ||
            "A group member";
          const groupName =
            nudge.groupName ||
            groupById(nudge.groupId)?.name ||
            "your group";
          const currentDebt = currentDebtByNudge.get(nudge.id) ?? null;
          const settleAmount = currentDebt ?? nudge.amount;
          const alreadySettled = currentDebt === 0;

          return (
            <Card
              key={nudge.id}
              variant="amber"
              padding="md"
              className="!border-transparent p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-light-surface-card flex items-center justify-center shrink-0 text-on-amber-tint">
                  <Icon name="notifications" size={18} />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-body-sm font-semibold text-on-amber-tint">
                    {senderName} reminded you to settle{" "}
                    {formatINR(nudge.amount)} in {groupName}
                  </p>
                  {alreadySettled ? (
                    <p className="text-body-sm text-on-amber-tint/90">
                      {awaitingNudgeIds.has(nudge.id)
                        ? "A payment is waiting for confirmation, so there's nothing to pay now."
                        : `You don’t owe ${senderName} anything now.`}
                    </p>
                  ) : (
                    currentDebt !== null &&
                    currentDebt !== nudge.amount && (
                      <p className="text-body-sm text-on-amber-tint/90">
                        You owe {formatINR(currentDebt)} now.
                      </p>
                    )
                  )}
                  {nudge.message && (
                    <p className="text-body-sm text-on-amber-tint/90">
                      &ldquo;{nudge.message}&rdquo;
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 ml-auto">
                {onSettleEdge && currentUserId && !alreadySettled && !personById(nudge.from)?.deleted && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      // The reminder is cleared once the settlement is
                      // actually recorded, not when the sheet opens.
                      onSettleEdge(
                        {
                          from: currentUserId,
                          to: nudge.from,
                          amount: settleAmount,
                        },
                        nudge.groupId
                      )
                    }
                    className="md:!min-h-control-sm !px-3.5"
                  >
                    Settle
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void markNudgeRead(nudge.id)}
                  className="md:!min-h-control-sm !px-3"
                >
                  Dismiss
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
