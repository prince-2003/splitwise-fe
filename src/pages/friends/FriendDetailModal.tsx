import { useMemo, useState } from "react";
import { CATEGORY_META } from "@/domain/categories";
import { directLedgerConversionMessage } from "@/domain/directLedger";
import {
  computeDirectDebts,
  countingPending,
  getUserImpactOnExpense,
  pendingSettlementAmount,
} from "@/domain/ledger/balances";
import { computeGroupBalancesWithKitty } from "@/domain/ledger/kitty";
import { formatShortDate } from "@/domain/ledger/format";
import { isTokenForUser, useAppStore } from "@/store";
import type {
  DebtEdge,
  Expense,
  Group,
  Person,
  Settlement,
} from "@/domain/types";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { CurrencyText } from "@/components/CurrencyText";
import { CategoryGlyph, Icon } from "@/components/Icon";
import { PendingSettlementsList } from "@/features/settlements/PendingSettlements";

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export interface FriendDetailModalProps {
  friend: Person | null;
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  splittingFriendId?: string | null;
  onClose: () => void;
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  onOpenGroup: (groupId: string) => void;
  onInspectExpense: (expense: Expense) => void;
  onSplitWithFriend: (friend: Person) => void;
  /** Opens "add people" for the 1:1 with this friend (converts it into a group). */
  onAddPeople?: (friend: Person) => void;
}

export function FriendDetailModal({
  friend,
  groups,
  expenses,
  settlements,
  splittingFriendId = null,
  onClose,
  onSettleEdge,
  onOpenGroup,
  onInspectExpense,
  onSplitWithFriend,
  onAddPeople,
}: FriendDetailModalProps) {
  const [confirmingAddPeople, setConfirmingAddPeople] = useState(false);
  const [confirmFriendId, setConfirmFriendId] = useState<string | null>(null);
  // Reset the confirmation whenever a different friend is shown (no effect needed).
  if ((friend?.id ?? null) !== confirmFriendId) {
    setConfirmFriendId(friend?.id ?? null);
    setConfirmingAddPeople(false);
  }
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const currentUserId = currentUser?.id ?? "";

  const { totalFriendNet, groupRows, recentSharedExpenses } = useMemo(() => {
    if (!friend || !currentUserId) {
      return { totalFriendNet: 0, groupRows: [], recentSharedExpenses: [] };
    }

    const sharedGroups = groups.filter(
      (g) =>
        isTokenForUser(tokens[g.id], currentUserId) &&
        g.memberIds.includes(friend.id)
    );
    const sharedGroupIds = new Set(sharedGroups.map((g) => g.id));

    let totalNet = 0;
    const rows = sharedGroups.map((g) => {
      const gExp = expenses.filter((e) => e.groupId === g.id);
      const gSet = settlements.filter((s) => s.groupId === g.id);
      const directEdges = computeDirectDebts(gExp, gSet);
      let net = 0;
      for (const edge of directEdges) {
        if (edge.from === friend.id && edge.to === currentUserId) {
          net += edge.amount;
        } else if (edge.from === currentUserId && edge.to === friend.id) {
          net -= edge.amount;
        }
      }
      net = Math.round(net * 100) / 100;
      totalNet = Math.round((totalNet + net) * 100) / 100;
      const hasWrite =
        !g.archivedAt && isTokenForUser(tokens[g.id], currentUserId, true);
      // Don't prompt to pay again what is already awaiting the friend's confirmation.
      const pending = pendingSettlementAmount(
        settlements,
        g.id,
        currentUserId,
        friend.id
      );
      let settleAmount = net < 0 ? Math.abs(net) : 0;
      // A payment of yours to anyone in the group that awaits confirmation is already sent.
      const iAmWaiting = gSet.some(
        (s) => s.from === currentUserId && s.status === "pending"
      );
      if (iAmWaiting) {
        const sent = countingPending(gSet);
        const planned = computeDirectDebts(gExp, sent).find(
          (e) => e.from === currentUserId && e.to === friend.id
        );
        const { balances } = computeGroupBalancesWithKitty(g, gExp, sent);
        settleAmount = Math.max(
          0,
          Math.min(
            planned?.amount ?? 0,
            -(balances[currentUserId] ?? 0),
            balances[friend.id] ?? 0
          )
        );
      }
      return {
        group: g,
        net,
        pending,
        settleAmount,
        waiting: iAmWaiting && net < -0.01 && settleAmount < 0.01 && pending < 0.01,
        canSettle: !friend.deleted && net < -0.01 && settleAmount >= 0.01 && hasWrite,
      };
    });

    const sharedExpenses = expenses
      .filter(
        (e) =>
          sharedGroupIds.has(e.groupId) &&
          (e.paidBy === friend.id ||
            e.splits.some((s) => s.personId === friend.id))
      )
      .slice()
      .sort((a, b) => {
        const ka = a.createdAt || a.date;
        const kb = b.createdAt || b.date;
        return ka < kb ? 1 : ka > kb ? -1 : 0;
      })
      .slice(0, 5);

    return {
      totalFriendNet: totalNet,
      groupRows: rows,
      recentSharedExpenses: sharedExpenses,
    };
  }, [friend, currentUserId, groups, tokens, expenses, settlements]);

  const groupById = (id: string) => groups.find((g) => g.id === id);

  return (
    <BottomSheet
      isOpen={!!friend}
      onClose={onClose}
      title={friend?.name ?? "Friend details"}
      subtitle={friend?.email || undefined}
      maxWidthClass="md:max-w-[500px]"
    >
      {friend && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Friend Identity & 1-on-1 Net Hero Card */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-light-surface-subtle flex items-center justify-center text-label-lg font-semibold text-light-on-surface shrink-0">
              {getInitials(friend.name)}
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-label-sm text-light-on-surface-muted">
                {Math.abs(totalFriendNet) < 0.01
                  ? "Balance"
                  : totalFriendNet > 0
                    ? "Owes you"
                    : "You owe"}
              </span>
              {Math.abs(totalFriendNet) < 0.01 ? (
                <span className="block text-title-md font-semibold text-light-on-surface">
                  Settled up
                </span>
              ) : (
                <CurrencyText
                  amount={Math.abs(totalFriendNet)}
                  className={`block text-mono-lg font-semibold ${
                    totalFriendNet > 0 ? "text-light-success" : "text-light-error"
                  }`}
                />
              )}
            </div>
          </div>

          {/* Per-Group balance Breakdown */}
          <PendingSettlementsList
            settlements={settlements}
            people={[friend]}
            groups={groups}
            groupIds={new Set(groupRows.map((r) => r.group.id))}
            withPersonId={friend.id}
          />

          <section aria-label="Balances by group" className="space-y-2">
            <h3 className="text-label-sm font-semibold text-light-on-surface-muted">
              By group
            </h3>
            {groupRows.length === 0 ? (
              <p className="text-body-sm text-light-on-surface-muted bg-light-surface-subtle rounded-xl px-3.5 py-3">
                No shared groups yet.
              </p>
            ) : (
              <div className="bg-light-surface-subtle rounded-xl divide-y divide-warm-stone">
                {groupRows.map(({ group, net, pending, waiting, settleAmount, canSettle }) => (
                  <div
                    key={group.id}
                    className="p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-semibold text-light-on-surface truncate">
                        {group.name}
                      </p>
                      {Math.abs(net) < 0.01 ? (
                        <span className="text-label-sm text-light-on-surface-muted">
                          Settled
                        </span>
                      ) : (
                        <CurrencyText
                          amount={net}
                          showSign
                          semantic
                          className="text-mono-sm font-semibold"
                        />
                      )}
                      {pending >= 0.01 && (
                        <p className="text-caption text-on-amber-tint">
                          <CurrencyText amount={pending} className="text-caption" />{" "}
                          pending confirmation
                        </p>
                      )}
                      {waiting && (
                        <p className="text-caption text-on-amber-tint">
                          Waiting for confirmation
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {canSettle && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            onClose();
                            onSettleEdge(
                              {
                                from: currentUserId,
                                to: friend.id,
                                amount: settleAmount,
                              },
                              group.id
                            );
                          }}
                          className="!min-h-tap md:!min-h-control-sm !px-3"
                        >
                          Settle
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          onClose();
                          onOpenGroup(group.id);
                        }}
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

          {/* Last 5 Shared Expenses */}
          {recentSharedExpenses.length > 0 && (
            <section aria-label="Recent shared expenses" className="space-y-2">
              <h3 className="text-label-sm font-semibold text-light-on-surface-muted">
                Recent shared expenses
              </h3>
              <div className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone overflow-hidden">
                {recentSharedExpenses.map((e) => {
                  const grp = groupById(e.groupId);
                  const impact = getUserImpactOnExpense(e, currentUserId);
                  const catMeta = CATEGORY_META[e.category] ?? CATEGORY_META.other;
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onInspectExpense(e);
                      }}
                      className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-alabaster/70 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${catMeta.tintClass}`}
                        >
                          <CategoryGlyph category={e.category} size={16} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-body-sm font-semibold text-light-on-surface truncate">
                            {e.title}
                          </p>
                          <p className="text-caption text-light-on-surface-muted truncate">
                            {formatShortDate(e.date)}
                            {grp?.name ? ` · ${grp.name}` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <CurrencyText
                          amount={Math.abs(impact) < 0.01 ? e.amount : impact}
                          showSign={Math.abs(impact) >= 0.01}
                          semantic={Math.abs(impact) >= 0.01}
                          className="text-mono-sm font-semibold"
                        />
                        <Icon
                          name="chevron_right"
                          size={15}
                          className="text-light-on-surface-muted"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Primary Split expense CTA */}
          <div className="pt-2 border-t border-warm-stone">
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                onSplitWithFriend(friend);
              }}
              disabled={!!splittingFriendId}
              loading={splittingFriendId === friend.id}
              loadingText="Opening..."
              className="w-full min-h-tap-lg"
            >
              <Icon name="add" size={17} />
              <span>Split expense</span>
            </Button>
            {onAddPeople && !confirmingAddPeople && (
              <Button
                variant="secondary"
                onClick={() => setConfirmingAddPeople(true)}
                disabled={!!splittingFriendId}
                className="w-full min-h-tap-lg mt-2"
              >
                <Icon name="person_add" size={17} />
                <span>Add people</span>
              </Button>
            )}
            {onAddPeople && confirmingAddPeople && (
              <div
                role="alertdialog"
                aria-label="Turn this 1:1 into a group"
                className="mt-2 bg-light-surface-subtle rounded-xl p-3.5 space-y-3"
              >
                <p className="text-body-sm text-light-on-surface">
                  {directLedgerConversionMessage(friend.name)}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmingAddPeople(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setConfirmingAddPeople(false);
                      onClose();
                      onAddPeople(friend);
                    }}
                  >
                    Continue
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
