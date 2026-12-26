import { useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { RingingBell } from "@/components/RingingBell";
import { CurrencyText } from "@/components/CurrencyText";
import { pendingSettlementAmount } from "@/domain/ledger/balances";
import { friendBalance } from "@/domain/ledger/plan";
import type { DebtEdge, Expense, Group, Person, Settlement } from "@/domain/types";
import { NUDGE_COOLDOWN_MS } from "@/features/settlements/BalancePanel";
import { BetweenYouTwo } from "@/features/settlements/BetweenYouTwo";
import { PendingSettlementsList } from "@/features/settlements/PendingSettlements";
import { isTokenForUser, useAppStore } from "@/store";

export interface FriendDetailsProps {
  friend: Person;
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  onOpenGroup: (groupId: string) => void;
  onInspectExpense?: (expense: Expense) => void;
  /** Lays out the top of the screen around the total balance. */
  intro: (balance: ReactNode) => ReactNode;
}

/** Everything about one friend: the phone sheet and the desktop side panel both show this. */
export function FriendDetails({
  friend,
  groups,
  expenses,
  settlements,
  onSettleEdge,
  onOpenGroup,
  onInspectExpense,
  intro,
}: FriendDetailsProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  const tokens = useAppStore((s) => s.tokens);
  const sentNudgeCooldowns = useAppStore((s) => s.sentNudgeCooldowns);
  const sendNudge = useAppStore((s) => s.sendNudge);
  const [remindingKey, setRemindingKey] = useState<string | null>(null);

  const sharedGroups = groups.filter(
    (g) => isTokenForUser(tokens[g.id], currentUserId) && g.memberIds.includes(friend.id)
  );
  let total = 0;
  const rows = sharedGroups.map((g) => {
    const { net, waiting } = friendBalance(
      g,
      expenses.filter((e) => e.groupId === g.id),
      settlements.filter((s) => s.groupId === g.id),
      currentUserId,
      friend.id
    );
    total = Math.round((total + net) * 100) / 100;
    const canAct =
      !friend.deleted && !g.archivedAt && isTokenForUser(tokens[g.id], currentUserId, true);
    const nudgeKey = `${g.id}:${friend.id}`;
    const remindedAt = sentNudgeCooldowns[nudgeKey];
    return {
      group: g,
      net,
      // A payment you already sent shows in the list above, so it needs no second note here.
      waiting:
        waiting && pendingSettlementAmount(settlements, g.id, currentUserId, friend.id) < 0.01,
      canSettle: canAct && net <= -0.01,
      canRemind: canAct && Math.round(net * 100) >= 100,
      nudgeKey,
      reminded: typeof remindedAt === "number" && Date.now() - remindedAt < NUDGE_COOLDOWN_MS,
    };
  });
  const isSettled = Math.abs(total) < 0.01;

  const balance = (
    <div>
      <span className="block text-label-sm text-light-on-surface-muted">
        {isSettled ? "Balance" : total > 0 ? "Owes you" : "You owe"}
      </span>
      {isSettled ? (
        <span className="block text-title-md font-semibold text-light-on-surface">
          {rows.some((r) => r.waiting) ? "Waiting for confirmation" : "Settled up"}
        </span>
      ) : (
        <CurrencyText
          amount={Math.abs(total)}
          className={`block text-mono-lg font-semibold ${
            total > 0 ? "text-light-success" : "text-light-error"
          }`}
        />
      )}
    </div>
  );

  return (
    <>
      {intro(balance)}

      <PendingSettlementsList
        settlements={settlements}
        people={[friend]}
        groups={groups}
        groupIds={new Set(sharedGroups.map((g) => g.id))}
        withPersonId={friend.id}
      />

      <section aria-label="Balances by group" className="space-y-2">
        <h3 className="text-label-sm font-semibold text-light-on-surface-muted">By group</h3>
        {rows.length === 0 ? (
          <p className="text-body-sm text-light-on-surface-muted bg-light-surface-subtle rounded-xl px-3.5 py-3">
            No shared groups yet.
          </p>
        ) : (
          <div className="bg-light-surface-subtle rounded-xl divide-y divide-warm-stone">
            {rows.map(({ group, net, waiting, canSettle, canRemind, nudgeKey, reminded }) => (
              <div key={group.id} className="p-3 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-semibold text-light-on-surface truncate">
                    {group.name}
                  </p>
                  {Math.abs(net) >= 0.01 ? (
                    <CurrencyText amount={net} showSign semantic className="text-mono-sm font-semibold" />
                  ) : (
                    !waiting && <span className="text-label-sm text-light-on-surface-muted">Settled</span>
                  )}
                  {waiting && (
                    <p className="text-caption text-on-amber-tint">Waiting for confirmation</p>
                  )}
                  {net <= -0.01 && friend.deleted && (
                    <p className="text-label-sm text-light-on-surface-muted">
                      This person deleted their account, so they can&apos;t confirm a payment.
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {canRemind && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={reminded || remindingKey === nudgeKey}
                      loading={remindingKey === nudgeKey}
                      loadingText="Sending..."
                      onClick={async () => {
                        setRemindingKey(nudgeKey);
                        try {
                          await sendNudge(group.id, { to: friend.id });
                        } finally {
                          setRemindingKey((key) => (key === nudgeKey ? null : key));
                        }
                      }}
                      className="!min-h-tap md:!min-h-control-sm !px-3 gap-1.5"
                    >
                      <RingingBell rung={reminded} />
                      {reminded ? "Reminded" : "Remind"}
                    </Button>
                  )}
                  {canSettle && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        onSettleEdge(
                          { from: currentUserId, to: friend.id, amount: Math.abs(net) },
                          group.id
                        )
                      }
                      className="!min-h-tap md:!min-h-control-sm !px-3"
                    >
                      Settle
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onOpenGroup(group.id)}
                    className="!min-h-tap md:!min-h-control-sm !px-3"
                  >
                    Open
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <BetweenYouTwo
        key={friend.id}
        expenses={expenses.filter((e) => sharedGroups.some((g) => g.id === e.groupId))}
        groups={groups}
        currentUserId={currentUserId}
        friend={friend}
        onInspectExpense={onInspectExpense}
      />
    </>
  );
}
