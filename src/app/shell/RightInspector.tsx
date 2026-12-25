import { BetweenYouTwo } from "@/features/settlements/BetweenYouTwo";
import { useState } from "react";
import { friendBalance } from "@/domain/ledger/plan";
import { isTokenForUser, useAppStore } from "@/store";
import type {
  DebtEdge,
  Expense,
  Group,
  Person,
  Settlement,
} from "@/domain/types";
import { Button } from "@/components/Button";
import { CurrencyText } from "@/components/CurrencyText";
import { AccountPairingCard } from "@/features/devices/AccountPairingCard";
import {
  NetPositionAndSettlementsPanel,
  NUDGE_COOLDOWN_MS,
} from "@/features/settlements/BalancePanel";

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export interface RightInspectorProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  hasTrustedAccountAccess: boolean;
  pairingRefreshKey?: number;
  selectedFriend?: Person | null;
  splittingFriendId?: string | null;
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  onJoinGroup?: (groupId: string) => void;
  onOpenGroup?: (groupId: string) => void;
  onSplitWithFriend?: (friend: Person) => void;
  onOpenAccountLink?: () => void;
}

export function RightInspector({
  groups,
  people,
  expenses,
  settlements,
  hasTrustedAccountAccess,
  pairingRefreshKey = 0,
  selectedFriend = null,
  splittingFriendId = null,
  onSettleEdge,
  onJoinGroup,
  onOpenGroup,
  onSplitWithFriend,
}: RightInspectorProps) {
  const {
    currentUser,
    tokens,
    activeNav,
    isOnline,
    isSyncingQueue,
    pendingQueue,
    sentNudgeCooldowns,
    sendNudge,
    flushQueue,
    setActiveNav,
  } = useAppStore();
  const [remindingFriendKey, setRemindingFriendKey] = useState<string | null>(
    null
  );

  const currentUserId = currentUser?.id ?? "";

  const renderContent = () => {
    if (activeNav === "activity") {
      return (
        <div className="space-y-4">
          {(!isOnline || pendingQueue.length > 0) && (
            <article className="bg-amber-tint text-on-amber-tint rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full bg-amber shrink-0"
                  aria-hidden="true"
                />
                <h2 className="text-label-lg font-semibold">
                  {isOnline ? "Not synced yet" : "Offline"}
                </h2>
              </div>
              <p className="text-body-sm">
                {pendingQueue.length > 0
                  ? `${pendingQueue.length} ${
                      pendingQueue.length === 1 ? "change" : "changes"
                    } saved here. They sync automatically.`
                  : "Changes are saved here and sync when you're back."}
              </p>
              {pendingQueue.length > 0 && (
                <Button
                  variant="primary"
                  onClick={() => void flushQueue()}
                  disabled={!isOnline}
                  loading={isSyncingQueue}
                  loadingText="Syncing..."
                  className="w-full"
                >
                  Sync now
                </Button>
              )}
            </article>
          )}

          <NetPositionAndSettlementsPanel
            groups={groups}
            people={people}
            expenses={expenses}
            settlements={settlements}
            onSettleEdge={onSettleEdge}
            onJoinGroup={onJoinGroup}
            showSettlementsList={false}
          />
        </div>
      );
    }

    if (activeNav === "friends") {
      if (!selectedFriend) {
        return (
          <p className="px-1 pt-2 text-body-sm text-light-on-surface-muted">
            Select a friend to see your balances with them.
          </p>
        );
      }

      const sharedGroups = groups.filter(
        (g) =>
          isTokenForUser(tokens[g.id], currentUserId) &&
          g.memberIds.includes(selectedFriend.id)
      );

      let totalFriendNet = 0;
      const groupRows = sharedGroups.map((g) => {
        const gExp = expenses.filter((e) => e.groupId === g.id);
        const gSet = settlements.filter((s) => s.groupId === g.id);
        const { net, waiting } = friendBalance(g, gExp, gSet, currentUserId, selectedFriend.id);
        totalFriendNet = Math.round((totalFriendNet + net) * 100) / 100;
        return { group: g, net, waiting };
      });

      return (
        <div className="space-y-4">
          <article className="bg-light-surface-card border border-warm-stone rounded-xl p-4 md:p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-light-surface-subtle flex items-center justify-center text-body-sm font-semibold text-light-on-surface shrink-0">
                {getInitials(selectedFriend.name)}
              </div>
              <div className="min-w-0">
                <h2 className="text-title-md font-semibold text-light-on-surface truncate">
                  {selectedFriend.name}
                </h2>
                <p className="text-label-sm text-light-on-surface-muted truncate">
                  {selectedFriend.email}
                </p>
              </div>
            </div>

            <div>
              <p className="text-label-sm text-light-on-surface-muted">
                {Math.abs(totalFriendNet) < 0.01
                  ? "Balance"
                  : totalFriendNet > 0
                    ? "Owes you"
                    : "You owe"}
              </p>
              {Math.abs(totalFriendNet) < 0.01 ? (
                <p className="text-title-md font-semibold text-light-success">
                  {groupRows.some((r) => r.waiting) ? "Waiting for confirmation" : "Settled up"}
                </p>
              ) : (
                <CurrencyText
                  amount={Math.abs(totalFriendNet)}
                  className={`text-mono-lg font-bold block ${
                    totalFriendNet > 0 ? "text-light-success" : "text-light-error"
                  }`}
                />
              )}
            </div>

            {onSplitWithFriend && (
              <Button
                variant="primary"
                onClick={() => onSplitWithFriend(selectedFriend)}
                disabled={!!splittingFriendId}
                loading={splittingFriendId === selectedFriend.id}
                loadingText="Opening..."
                className="w-full"
              >
                Split expense
              </Button>
            )}
          </article>

          <section aria-label="Balances by group" className="space-y-2">
            <h3 className="px-1 text-label-sm font-semibold text-light-on-surface-muted">
              By group
            </h3>
            {groupRows.length === 0 ? (
              <p className="px-1 text-label-sm text-light-on-surface-muted">
                No shared groups yet.
              </p>
            ) : (
              <div className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone">
                {groupRows.map(({ group, net, waiting }) => {
                  const canSettle =
                    net < -0.01 &&
                    !selectedFriend.deleted &&
                    !group.archivedAt &&
                    isTokenForUser(tokens[group.id], currentUserId, true);
                  const canRemindFriend =
                    Math.round(net * 100) >= 100 &&
                    !selectedFriend.deleted &&
                    !group.archivedAt &&
                    isTokenForUser(tokens[group.id], currentUserId, true);
                  const friendNudgeKey = `${group.id}:${selectedFriend.id}`;
                  const friendCooldownAt = sentNudgeCooldowns[friendNudgeKey];
                  const friendReminded =
                    typeof friendCooldownAt === "number" &&
                    Date.now() - friendCooldownAt < NUDGE_COOLDOWN_MS;
                  const friendReminding = remindingFriendKey === friendNudgeKey;
                  const openGroup = () =>
                    onOpenGroup
                      ? onOpenGroup(group.id)
                      : setActiveNav("group", group.id);

                  return (
                    <div
                      key={group.id}
                      className="px-3.5 py-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-sm font-medium text-light-on-surface truncate">
                          {group.name}
                        </span>
                        {Math.abs(net) < 0.01 ? (
                          <span className="text-label-sm font-semibold text-light-on-surface-muted shrink-0">
                            {waiting ? "Waiting for confirmation" : "Settled"}
                          </span>
                        ) : (
                          <CurrencyText
                            amount={net}
                            showSign
                            semantic
                            className="text-mono-sm font-semibold shrink-0"
                          />
                        )}
                      </div>

                      {net < -0.01 && selectedFriend.deleted && (
                        <p className="text-label-sm text-light-on-surface-muted">
                          This person deleted their account, so they can&apos;t confirm a payment.
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-1.5">
                        {canRemindFriend && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={friendReminded || friendReminding}
                            loading={friendReminding}
                            loadingText="Sending..."
                            onClick={async () => {
                              setRemindingFriendKey(friendNudgeKey);
                              try {
                                await sendNudge(group.id, {
                                  to: selectedFriend.id,
                                });
                              } finally {
                                setRemindingFriendKey((cur) =>
                                  cur === friendNudgeKey ? null : cur
                                );
                              }
                            }}
                            className="md:!min-h-control-sm !px-3"
                          >
                            {friendReminded ? "Reminded" : "Remind"}
                          </Button>
                        )}
                        {canSettle && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              onSettleEdge(
                                {
                                  from: currentUserId,
                                  to: selectedFriend.id,
                                  amount: Math.abs(net),
                                },
                                group.id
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
                          onClick={openGroup}
                          className="md:!min-h-control-sm !px-3"
                        >
                          Open
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <BetweenYouTwo
            key={selectedFriend.id}
            expenses={expenses.filter((e) => sharedGroups.some((g) => g.id === e.groupId))}
            groups={groups}
            currentUserId={currentUserId}
            friend={selectedFriend}
          />
        </div>
      );
    }

    if (activeNav === "devices") {
      return hasTrustedAccountAccess ? (
        <AccountPairingCard refreshTrigger={pairingRefreshKey} />
      ) : (
        <article className="bg-obsidian text-on-obsidian border border-on-obsidian/12 rounded-xl p-5 space-y-2">
          <h2 className="text-title-md font-semibold text-on-obsidian">
            Link another device
          </h2>
          <p className="text-body-sm text-warm-stone">
            Verify this device first before linking additional browsers.
          </p>
        </article>
      );
    }

    if (activeNav === "account") return null;

    return (
      <NetPositionAndSettlementsPanel
        groups={groups}
        people={people}
        expenses={expenses}
        settlements={settlements}
        onSettleEdge={onSettleEdge}
        onJoinGroup={onJoinGroup}
        showSettlementsList
      />
    );
  };

  return (
    <aside
      aria-label="Context inspector"
      className="hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen md:overflow-y-auto border-l border-warm-stone bg-alabaster p-4 lg:p-5"
    >
      {renderContent()}
    </aside>
  );
}
