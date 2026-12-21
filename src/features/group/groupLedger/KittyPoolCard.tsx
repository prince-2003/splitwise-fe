import { useMemo, useState } from "react";
import {
  applyKittySetAside,
  computeKittyRemainingPaise,
  formatINR,
  formatShortDate,
  isActiveExpense,
  kittyNoteFor,
  toPaise,
} from "@/core/ledger";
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

  const [historyOpen, setHistoryOpen] = useState(false);

  // Same set-aside the server uses for settle-up; stakes sum to the pool.
  const setAside = useMemo(
    () => applyKittySetAside({}, activeGroup, groupExpenses),
    [activeGroup, groupExpenses]
  );
  const kittyNote = kittyNoteFor(
    {
      setAsidePaise: setAside.setAsidePaise,
      holderId: kittyHolderId,
      stakes: setAside.stakes,
    },
    currentUserId
  );

  const history = useMemo(() => {
    const nameOf = (id: string | null) =>
      !id ? "someone" : id === currentUserId ? "You" : personById(id)?.name.split(" ")[0] ?? "Member";
    const rows: { key: string; at: string; text: string }[] = [];
    for (const e of groupExpenses) {
      if (!isActiveExpense(e)) continue;
      const amt = formatINR(toPaise(e.amount) / 100);
      const at = e.date || e.createdAt;
      if (e.kind === "kitty_topup") rows.push({ key: e.id, at, text: `${nameOf(e.paidBy)} topped up ${amt}` });
      else if (e.kind === "kitty_refund") rows.push({ key: e.id, at, text: `${nameOf(e.paidBy)} returned ${amt}` });
      else if (e.source === "kitty") rows.push({ key: e.id, at, text: `${e.title || "Kitty spend"}: ${amt}` });
    }
    (activeGroup.kittyLog ?? []).forEach((l, i) => {
      const text =
        l.type === "enabled"
          ? `Kitty turned on by ${nameOf(l.by)}${l.holderId ? `, held by ${nameOf(l.holderId)}` : ""}`
          : l.type === "disabled"
            ? `Kitty turned off by ${nameOf(l.by)}`
            : l.type === "holder_changed"
              ? `Holder changed to ${nameOf(l.holderId)}`
              : `Holder cleared${l.by ? ` (${nameOf(l.by)} left)` : ""}`;
      rows.push({ key: `log-${i}`, at: l.at, text });
    });
    return rows.sort((a, b) => b.at.localeCompare(a.at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupExpenses, activeGroup.kittyLog, people, currentUserId]);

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
          <div className="w-9 h-9 rounded-full bg-emerald-tint text-on-emerald-tint flex items-center justify-center shrink-0">
            <Icon name="account_balance_wallet" size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-title-md font-semibold text-light-on-surface">
              Kitty
            </h2>
            <p className="text-body-sm text-light-on-surface-muted truncate">
              Held by {kittyHolderName}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="block text-label-sm text-light-on-surface-muted">
            Left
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
        <p className="text-body-sm text-light-on-surface-muted">
          No kitty holder yet. The owner can pick one in group settings.
        </p>
      )}

      {hasWriteAccess && !isArchived && onPrefillExpense && kittyHolderId && (
        <div className="flex flex-wrap items-center gap-2">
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
              Members top up by paying you.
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
                  // Give each contributor back exactly their stake (sums to the pool).
                  ...(setAside.stakes.length > 0 && {
                    splitMethod: "exact" as const,
                    splits: setAside.stakes.map((s) => ({ personId: s.personId, share: s.paise / 100 })),
                  }),
                })
              }
              className="!min-h-[44px] md:!min-h-[36px] !px-3 ml-auto"
            >
              Return leftover ({formatINR(kittyRemaining)})
            </Button>
          )}
        </div>
      )}

      {kittyNote && (
        <p className="text-label-sm text-light-on-surface-muted">{kittyNote}</p>
      )}

      {history.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={historyOpen}
            aria-controls={`kitty-history-${activeGroup.id}`}
            onClick={() => setHistoryOpen((o) => !o)}
            className="inline-flex items-center gap-1 text-label-sm text-light-on-surface-muted cursor-pointer min-h-[32px]"
          >
            <Icon name={historyOpen ? "expand_less" : "expand_more"} size={16} />
            History
          </button>
          {historyOpen && (
            <ul id={`kitty-history-${activeGroup.id}`} className="mt-1 space-y-1 max-h-60 overflow-y-auto">
              {history.map((h) => (
                <li key={h.key} className="flex justify-between gap-3 text-body-sm text-light-on-surface">
                  <span className="min-w-0">{h.text}</span>
                  <span className="shrink-0 text-light-on-surface-muted">{formatShortDate(h.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
