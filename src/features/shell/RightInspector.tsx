import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  computeDirectDebts,
  computeGroupBalancesWithKitty,
  computeSimplifiedDebts,
  formatINR,
  kittyNoteFor,
  pendingSettlementAmount,
} from "@/core/ledger";
import type { KittySetAside } from "@/core/ledger";
import { readGuestSecret } from "@/core/storageConstants";
import { isTokenForUser, useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  Group,
  Person,
  Settlement,
} from "@/core/types";
import { Button } from "@/ui/Button";
import { CurrencyText } from "@/ui/CurrencyText";
import { EmptyArt } from "@/ui/EmptyArt";
import { Icon } from "@/ui/Icon";
import { FADE_TRANSITION } from "@/ui/motion";
import { SimplifySwitch } from "@/features/shell/SimplifySwitch";
import { AccountPairingCard } from "@/features/devices/AccountPairingCard";
import { PendingSettlementsList } from "@/features/settlements/PendingSettlements";

const NUDGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export interface NetPositionAndSettlementsPanelProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  onJoinGroup?: (groupId: string) => void;
  showSettlementsList?: boolean;
  compactTransfersToggle?: boolean;
}

/**
 * Shared Net Position & Actionable Settlements panel rendered in the desktop
 * RightInspector as well as the mobile Group Ledger "Balances & settle" segment.
 */
export function NetPositionAndSettlementsPanel({
  groups,
  people,
  expenses,
  settlements,
  onSettleEdge,
  onJoinGroup,
  showSettlementsList = true,
  compactTransfersToggle = false,
}: NetPositionAndSettlementsPanelProps) {
  const {
    currentUser,
    tokens,
    activeNav,
    activeGroupId,
    simplifyDebts,
    sentNudgeCooldowns,
    sendNudge,
  } = useAppStore();
  const [transfersExpanded, setTransfersExpanded] = useState(false);
  const [remindingKey, setRemindingKey] = useState<string | null>(null);

  const currentUserId = currentUser?.id ?? "";
  const personById = (id: string) => people.find((p) => p.id === id);

  // Outside a group the list is personal; other people's payments belong to the group's own page.
  const inGroup = activeNav === "group" && !!activeGroupId;
  const scopedGroups =
    activeNav === "group" && activeGroupId
      ? groups.filter((g) => g.id === activeGroupId)
      : groups.filter((g) => isTokenForUser(tokens[g.id], currentUserId));

  let totalOwedToYou = 0;
  let totalYouOwe = 0;

  const actionableDebts: {
    edge: DebtEdge;
    groupId: string;
    groupName: string;
  }[] = [];
  const groupBalancesById = new Map<string, Record<string, number>>();
  const kittyNotes: { groupName: string; kitty: KittySetAside }[] = [];

  for (const g of scopedGroups) {
    const gExp = expenses.filter((e) => e.groupId === g.id);
    const gSet = settlements.filter((s) => s.groupId === g.id);
    const { balances, kitty } = computeGroupBalancesWithKitty(g, gExp, gSet);
    if (kitty.setAsidePaise > 0) kittyNotes.push({ groupName: g.name, kitty });
    if (g.archivedAt) {
      balances["__archived__"] = 1;
    }
    groupBalancesById.set(g.id, balances);

    const edges = simplifyDebts
      ? computeSimplifiedDebts(balances)
      : computeDirectDebts(gExp, gSet);

    for (const edge of edges) {
      if (currentUserId && edge.to === currentUserId) {
        totalOwedToYou += edge.amount;
      }
      if (currentUserId && edge.from === currentUserId) {
        totalYouOwe += edge.amount;
      }
      if (inGroup || edge.from === currentUserId || edge.to === currentUserId) {
        actionableDebts.push({ edge, groupId: g.id, groupName: g.name });
      }
    }
  }

  totalOwedToYou = Math.round(totalOwedToYou * 100) / 100;
  totalYouOwe = Math.round(totalYouOwe * 100) / 100;
  const netTotal = Math.round((totalOwedToYou - totalYouOwe) * 100) / 100;
  const sumVolume = totalOwedToYou + totalYouOwe;

  const isGuestGroupView =
    !currentUser && activeNav === "group" && !!activeGroupId;

  const showList =
    showSettlementsList || (compactTransfersToggle && transfersExpanded);
  const modeTitle = !inGroup
    ? "Your settlements"
    : simplifyDebts
      ? "Simplified settlements"
      : "Direct balances";
  const transferCount = `${actionableDebts.length} ${
    actionableDebts.length === 1 ? "transfer" : "transfers"
  }`;
  const isSettled = Math.abs(netTotal) < 0.01;

  return (
    <div>
      {isGuestGroupView ? (
        <article className="bg-light-surface-card border border-warm-stone rounded-xl p-4 md:p-5 space-y-3">
          <h2 className="text-label-sm font-semibold text-light-on-surface-muted">
            Your balance
          </h2>
          <p className="text-body-sm text-light-on-surface-muted">
            Join this group to see your balance and settle up.
          </p>
          {activeGroupId &&
            (tokens[activeGroupId]?.groupSecret ||
              readGuestSecret(activeGroupId)) &&
            onJoinGroup && (
            <Button
              variant="primary"
              onClick={() => onJoinGroup(activeGroupId)}
              className="w-full"
            >
              Join group
            </Button>
          )}
        </article>
      ) : (
        <article className="bg-light-surface-card border border-warm-stone rounded-xl px-4 pt-4 pb-3 md:px-5 md:pt-5 md:pb-4">
          <h2 className="text-label-sm font-semibold text-light-on-surface-muted">
            {activeNav === "group" ? "Group balance" : "Net balance"}
          </h2>
          <CurrencyText
            amount={isSettled ? 0 : netTotal}
            showSign={!isSettled}
            semantic={!isSettled}
            className="text-mono-xl font-bold block mt-1"
          />
          {sumVolume < 0.01 ? (
            <p className="mt-1 text-body-sm text-light-on-surface-muted">
              All settled up
            </p>
          ) : (
            <p className="mt-1 text-body-sm text-light-on-surface-muted flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
              {(totalOwedToYou >= 0.01 || totalYouOwe < 0.01) && (
              <span className="whitespace-nowrap">
                <span>Owed to you</span>{" "}
                <CurrencyText
                  amount={totalOwedToYou}
                  className="font-semibold text-light-success"
                />
              </span>
              )}
              {totalYouOwe >= 0.01 && (
              <span className="whitespace-nowrap">
                <span>You owe</span>{" "}
                <CurrencyText
                  amount={totalYouOwe}
                  className="font-semibold text-light-error"
                />
              </span>
              )}
            </p>
          )}

          {compactTransfersToggle && !showSettlementsList && actionableDebts.length > 0 && (
            <button
              type="button"
              aria-expanded={transfersExpanded}
              onClick={() => setTransfersExpanded((prev) => !prev)}
              className="mt-2 -ml-1 min-h-tap px-1 inline-flex items-center gap-1.5 rounded-md text-label-sm font-semibold text-light-on-surface cursor-pointer hover:opacity-80 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <span>{modeTitle}</span>
              <span aria-hidden="true" className="font-normal text-light-on-surface-muted">
                ·
              </span>
              <span className="font-normal text-light-on-surface-muted">
                {transferCount}
              </span>
              <Icon
                name={transfersExpanded ? "expand_less" : "expand_more"}
                size={16}
                className="text-light-on-surface-muted"
              />
            </button>
          )}
        </article>
      )}

      {currentUser && (
        <PendingSettlementsList
          settlements={settlements}
          people={people}
          groups={groups}
          groupIds={new Set(scopedGroups.map((g) => g.id))}
          showGroupName={activeNav !== "group"}
          className="mt-5"
        />
      )}

      <div
        className={`grid ${
          showList
            ? "grid-rows-[1fr] opacity-100 mt-5"
            : "grid-rows-[0fr] opacity-0 pointer-events-none"
        } transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)]`}
      >
        <div className="min-h-0 overflow-hidden" inert={!showList}>
          <section
            aria-label="Actionable transfers"
            aria-hidden={!showList}
            className="space-y-2"
          >
            <div className="flex items-center justify-between gap-2 px-0.5">
              {compactTransfersToggle ? (
                <p className="text-label-sm text-light-on-surface-muted">
                  {!inGroup
                    ? "Payments you make or receive"
                    : simplifyDebts
                      ? "Fewest payments to settle everyone up"
                      : "Individual balances from each expense"}
                </p>
              ) : (
                <h2 className="text-label-lg font-semibold text-light-on-surface">
                  {modeTitle}
                </h2>
              )}
              {inGroup && <SimplifySwitch />}
            </div>

            {actionableDebts.length === 0 ? (
              <div className="py-2">
                <EmptyArt kind="settled" />
                <p className="mt-1 text-body-sm text-light-on-surface-muted inline-flex items-center gap-1.5 w-full justify-center">
                  <Icon name="check_circle" size={16} className="text-light-success" />
                  All settled up
                </p>
              </div>
            ) : (
              <div className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone">
                <AnimatePresence initial={false}>
                  {actionableDebts.map(({ edge, groupId, groupName }) => {
                    const fromPerson = personById(edge.from);
                    const toPerson = personById(edge.to);
                    const fromYou = edge.from === currentUserId;
                    const toYou = edge.to === currentUserId;

                    const fromLabel = fromYou
                      ? "You"
                      : fromPerson?.name.split(" ")[0] ?? "?";
                    const toLabel = toYou
                      ? "You"
                      : toPerson?.name.split(" ")[0] ?? "?";
                    const hasAccess =
                      fromYou &&
                      !groupBalancesById.get(groupId)?.["__archived__"] &&
                      isTokenForUser(tokens[groupId], currentUserId, true);
                    const balances = groupBalancesById.get(groupId);
                    const maxNetSettle = (() => {
                      if (!hasAccess) return 0;
                      if (simplifyDebts || !balances) return edge.amount;
                      const myDebt = Math.max(0, -(balances[currentUserId] ?? 0));
                      const receiverOwed = Math.max(0, balances[edge.to] ?? 0);
                      return (
                        Math.round(Math.min(edge.amount, myDebt, receiverOwed) * 100) /
                        100
                      );
                    })();
                    // Amounts already recorded by the payer and awaiting the receiver's
                    // confirmation: don't prompt to pay them twice.
                    const pendingAmt = pendingSettlementAmount(
                      settlements,
                      groupId,
                      edge.from,
                      edge.to
                    );
                    const remainingToSettle = Math.max(
                      0,
                      Math.round((maxNetSettle - pendingAmt) * 100) / 100
                    );
                    // A deleted account can never confirm a payment.
                    const payeeDeleted = fromYou && Boolean(toPerson?.deleted);
                    const canSettle =
                      hasAccess && !payeeDeleted && remainingToSettle >= 0.01;
                    // Receiver can record a payment they got outside Splitr (confirmed at once).
                    const canRecordReceived =
                      toYou &&
                      !groupBalancesById.get(groupId)?.["__archived__"] &&
                      isTokenForUser(tokens[groupId], currentUserId, true);
                    const maxReceivable = (() => {
                      if (!canRecordReceived) return 0;
                      if (simplifyDebts || !balances) return edge.amount;
                      const payerDebt = Math.max(0, -(balances[edge.from] ?? 0));
                      const myOwed = Math.max(0, balances[currentUserId] ?? 0);
                      return (
                        Math.round(Math.min(edge.amount, payerDebt, myOwed) * 100) / 100
                      );
                    })();
                    const showRecordReceived = canRecordReceived && maxReceivable >= 0.01;
                    const canRemind =
                      toYou &&
                      !fromPerson?.deleted &&
                      Math.round(edge.amount * 100) >= 100 &&
                      !groupBalancesById.get(groupId)?.["__archived__"] &&
                      isTokenForUser(tokens[groupId], currentUserId, true);
                    const nudgeKey = `${groupId}:${edge.from}`;
                    const cooldownAt = sentNudgeCooldowns[nudgeKey];
                    const isReminded =
                      typeof cooldownAt === "number" &&
                      Date.now() - cooldownAt < NUDGE_COOLDOWN_MS;
                    const isReminding = remindingKey === nudgeKey;

                    const hasActions = canSettle || showRecordReceived || canRemind;

                    return (
                      <motion.div
                        key={`${groupId}-${edge.from}-${edge.to}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={FADE_TRANSITION}
                        className="px-3.5 py-3 space-y-2"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-label-lg font-semibold text-light-on-surface truncate">
                              {fromLabel}
                              <span aria-hidden="true" className="text-light-on-surface-muted font-normal">
                                {" → "}
                              </span>
                              <span className="sr-only"> to </span>
                              {toLabel}
                            </p>
                            {activeNav !== "group" && (
                              <p className="text-label-sm text-light-on-surface-muted mt-0.5 truncate">
                                {groupName}
                              </p>
                            )}
                          </div>
                          <CurrencyText
                            amount={edge.amount}
                            className={`text-mono-md font-semibold shrink-0 ${
                              toYou
                                ? "text-light-success"
                                : fromYou
                                ? "text-light-error"
                                : "text-light-on-surface"
                            }`}
                          />
                        </div>

                        {payeeDeleted && (
                          <p className="text-label-sm text-light-on-surface-muted">
                            This person deleted their account, so they can&apos;t confirm a payment.
                          </p>
                        )}

                        {pendingAmt >= 0.01 && (
                          <p className="text-label-sm text-on-amber-tint inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber shrink-0" aria-hidden="true" />
                            <span>
                              <span>{formatINR(pendingAmt)}</span>{" "}
                              pending confirmation
                            </span>
                          </p>
                        )}

                        {hasAccess && !payeeDeleted && !canSettle && pendingAmt < 0.01 && (
                          <p className="text-label-sm text-light-on-surface-muted">
                            {inGroup
                              ? "Covered by net balances. Turn on Simplify to settle."
                              : "Covered by net balances. Turn on Simplify in the group to settle."}
                          </p>
                        )}

                        {hasActions && (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {canRemind && (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={isReminded || isReminding}
                                onClick={async () => {
                                  setRemindingKey(nudgeKey);
                                  try {
                                    await sendNudge(groupId, { to: edge.from });
                                  } finally {
                                    setRemindingKey((cur) =>
                                      cur === nudgeKey ? null : cur
                                    );
                                  }
                                }}
                                className="md:!min-h-control-sm !px-3 gap-1.5"
                              >
                                <Icon name="notifications" size={14} />
                                <span>
                                  {isReminding
                                    ? "Sending..."
                                    : isReminded
                                      ? "Reminded"
                                      : "Remind"}
                                </span>
                              </Button>
                            )}
                            {showRecordReceived && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  onSettleEdge(
                                    maxReceivable < edge.amount
                                      ? { ...edge, amount: maxReceivable }
                                      : edge,
                                    groupId
                                  )
                                }
                                className="md:!min-h-control-sm !px-3"
                              >
                                Mark received
                              </Button>
                            )}
                            {canSettle && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() =>
                                  onSettleEdge(
                                    remainingToSettle < edge.amount
                                      ? { ...edge, amount: remainingToSettle }
                                      : edge,
                                    groupId
                                  )
                                }
                                className="md:!min-h-control-sm !px-3.5"
                              >
                                {remainingToSettle < edge.amount
                                  ? `Settle up (${formatINR(remainingToSettle)})`
                                  : "Settle up"}
                              </Button>
                            )}
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
            {kittyNotes.map(({ groupName, kitty }) => {
              const note = kittyNoteFor(kitty, currentUserId);
              return note ? (
                <p key={groupName} className="px-0.5 text-label-sm text-light-on-surface-muted">
                  {scopedGroups.length > 1 ? `${groupName}: ` : ""}
                  {note}
                </p>
              ) : null;
            })}
          </section>
        </div>
      </div>
    </div>
  );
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
        const directEdges = computeDirectDebts(gExp, gSet);
        let net = 0;
        for (const edge of directEdges) {
          if (edge.from === selectedFriend.id && edge.to === currentUserId) {
            net += edge.amount;
          } else if (
            edge.from === currentUserId &&
            edge.to === selectedFriend.id
          ) {
            net -= edge.amount;
          }
        }
        net = Math.round(net * 100) / 100;
        totalFriendNet = Math.round((totalFriendNet + net) * 100) / 100;
        return { group: g, net };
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
                  Settled up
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
                {groupRows.map(({ group, net }) => {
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
                            Settled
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
