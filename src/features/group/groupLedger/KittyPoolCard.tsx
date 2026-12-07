import { useMemo } from "react";
import { computeKittyRemainingPaise, formatINR } from "@/core/ledger";
import { useAppStore } from "@/core/store";
import type { Expense, Group, Person } from "@/core/types";
import type { ExpenseFormPrefill } from "@/hooks/useExpenseForm";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";

interface KittyPoolCardProps {
  activeGroup: Group;
  groupExpenses: Expense[];
  people: Person[];
  hasWriteAccess: boolean;
  isArchived: boolean;
  onPrefillExpense?: (prefill: ExpenseFormPrefill) => void;
}

export function KittyPoolCard({
  activeGroup,
  groupExpenses,
  people,
  hasWriteAccess,
  isArchived,
  onPrefillExpense,
}: KittyPoolCardProps) {
  const { currentUser } = useAppStore();
  const currentUserId = currentUser?.id ?? "";

  const personById = (id: string) => people.find((p) => p.id === id);

  const kittyRemainingPaise = useMemo(() => {
    if (!activeGroup.kittyEnabled) return 0;
    return computeKittyRemainingPaise(groupExpenses);
  }, [activeGroup.kittyEnabled, groupExpenses]);
  const kittyRemaining = kittyRemainingPaise / 100;
  // The server only accepts kitty writes once an explicit holder is chosen (no owner fallback).
  const kittyHolderId = activeGroup.kittyHolder || "";
  const isKittyHolder = Boolean(kittyHolderId) && kittyHolderId === currentUserId;
  const kittyHolderName = !kittyHolderId
    ? "no one yet"
    : isKittyHolder
      ? "You"
      : personById(kittyHolderId)?.name.split(" ")[0] ?? "Member";

  if (!activeGroup.kittyEnabled) return null;

  return (
    <Card
      variant="elevated"
      padding="md"
      className="p-3.5 sm:p-4 space-y-3"
      aria-label="Trip Kitty Pool"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-tint text-on-emerald-tint flex items-center justify-center shrink-0">
            <Icon name="account_balance_wallet" size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-title-md font-semibold text-light-on-surface">
              Trip Kitty Pool
            </h2>
            <p className="text-body-sm text-light-on-surface-muted truncate">
              Held by {kittyHolderName}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="block text-label-sm text-light-on-surface-muted">
            Remaining Pool
          </span>
          <span
            className={`tabular-mono text-mono-md font-bold ${
              kittyRemainingPaise > 0
                ? "text-light-success"
                : kittyRemainingPaise < 0
                  ? "text-light-error"
                  : "text-light-on-surface"
            }`}
          >
            {formatINR(kittyRemaining)}
          </span>
        </div>
      </div>

      {hasWriteAccess && !isArchived && onPrefillExpense && !kittyHolderId && (
        <p className="pt-2 border-t border-warm-stone text-body-sm text-light-on-surface-muted">
          No kitty holder yet — the group owner can choose one in group settings before
          anyone tops up or spends from the kitty.
        </p>
      )}

      {hasWriteAccess && !isArchived && onPrefillExpense && kittyHolderId && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-warm-stone">
          {!isKittyHolder ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                onPrefillExpense({
                  key: `kitty-topup-${activeGroup.id}-${Date.now()}`,
                  groupId: activeGroup.id,
                  title: "Kitty Contribution",
                  paidBy: currentUserId,
                  category: "other",
                  kind: "kitty_topup",
                  split100ToPersonId: kittyHolderId,
                })
              }
              className="!min-h-[44px] md:!min-h-[36px] !px-3"
            >
              Top up Kitty
            </Button>
          ) : (
            <p className="text-body-sm text-light-on-surface-muted basis-full sm:basis-auto">
              Members top up by sending you money; you pay and refund from the pool.
            </p>
          )}

          {isKittyHolder && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() =>
                onPrefillExpense({
                  key: `kitty-spend-${activeGroup.id}-${Date.now()}`,
                  groupId: activeGroup.id,
                  title: "",
                  paidBy: kittyHolderId,
                  source: "kitty",
                })
              }
              className="!min-h-[44px] md:!min-h-[36px] !px-3"
            >
              Pay from Kitty
            </Button>
          )}

          {isKittyHolder && kittyRemainingPaise > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                onPrefillExpense({
                  key: `kitty-closeout-${activeGroup.id}-${Date.now()}`,
                  groupId: activeGroup.id,
                  title: "Kitty Closeout Refund",
                  amount: kittyRemaining,
                  paidBy: kittyHolderId,
                  category: "other",
                  kind: "kitty_refund",
                })
              }
              className="!min-h-[44px] md:!min-h-[36px] !px-3 ml-auto"
            >
              Refund Kitty ({formatINR(kittyRemaining)})
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
