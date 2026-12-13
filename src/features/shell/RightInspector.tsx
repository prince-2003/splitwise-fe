import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  computeDirectDebts,
  computeGroupBalances,
  computeSimplifiedDebts,
  formatINR,
  pendingSettlementAmount,
} from "@/core/ledger";
import { readGuestSecret } from "@/core/storageConstants";
import { isTokenForUser, useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  Group,
  Person,
  Settlement,
} from "@/core/types";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon } from "@/ui/Icon";
import { FADE_TRANSITION, SNAPPY_SPRING } from "@/ui/motion";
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

  for (const g of scopedGroups) {
    const gExp = expenses.filter((e) => e.groupId === g.id);
    const gSet = settlements.filter((s) => s.groupId === g.id);
    const balances = computeGroupBalances(g.memberIds, gExp, gSet);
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
      actionableDebts.push({ edge, groupId: g.id, groupName: g.name });
    }
  }

  totalOwedToYou = Math.round(totalOwedToYou * 100) / 100;
  totalYouOwe = Math.round(totalYouOwe * 100) / 100;
  const netTotal = Math.round((totalOwedToYou - totalYouOwe) * 100) / 100;
  const sumVolume = totalOwedToYou + totalYouOwe;
  const owedPct = sumVolume > 0 ? (totalOwedToYou / sumVolume) * 100 : 50;

  const isGuestGroupView =
    !currentUser && activeNav === "group" && !!activeGroupId;

  const showList =
    showSettlementsList || (compactTransfersToggle && transfersExpanded);

  return (
    <div>
      {isGuestGroupView ? (
        <article className="bg-light-surface-card border border-warm-stone rounded-xl p-5 space-y-3">
          <h2 className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-muted">
            Your Balance
          </h2>
          <p className="text-body-sm text-light-on-surface-muted">
            Join this group to see your personal balance and settle up.
          </p>
          {activeGroupId &&
            (tokens[activeGroupId]?.groupSecret ||
              readGuestSecret(activeGroupId)) &&
            onJoinGroup && (
            <button
              type="button"
              onClick={() => onJoinGroup(activeGroupId)}
              className="w-full min-h-[44px] px-4 rounded-full bg-obsidian text-on-obsidian text-body-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              Join Group
            </button>
          )}
        </article>
      ) : (
        <article className="bg-light-surface-card border border-warm-stone rounded-xl p-4 md:p-5 space-y-3 md:space-y-4">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <h2 className="text-label-sm font-semibold text-light-on-surface-muted truncate">
                {activeNav === "group" ? "Group balance" : "Net balance"}
              </h2>
              {netTotal > 0.01 ? (
                <Badge variant="emerald" size="sm" className="shrink-0">
                  In your favour
                </Badge>
              ) : netTotal < -0.01 ? (
                <Badge variant="coral" size="sm" className="shrink-0">
                  You owe overall
                </Badge>
              ) : sumVolume < 0.01 ? (
                <Badge variant="emerald" dot size="sm" className="shrink-0">
                  All settled
                </Badge>
              ) : (
                <Badge variant="neutral" size="sm" className="shrink-0">
                  Balanced net
                </Badge>
              )}
            </div>
            <CurrencyText
              amount={Math.abs(netTotal) < 0.01 ? 0 : netTotal}
              showSign={Math.abs(netTotal) >= 0.01}
              semantic={Math.abs(netTotal) >= 0.01}
              className="text-[clamp(1.375rem,1.02rem+1.786vw,1.75rem)] leading-[1.2] font-bold tracking-tight block mt-1.5"
            />
          </div>

          {/* Segmented Emerald / Coral Bar */}
          <div
            className="relative w-full h-2 rounded-full bg-light-surface-subtle overflow-hidden"
            aria-hidden="true"
          >
            {sumVolume > 0 ? (
              <>
                <motion.div
                  className="absolute inset-0 bg-emerald"
                  style={{ transformOrigin: "left" }}
                  initial={false}
                  animate={{ scaleX: owedPct / 100 }}
                  transition={SNAPPY_SPRING}
                />
                <motion.div
                  className="absolute inset-0 bg-coral"
                  style={{ transformOrigin: "right" }}
                  initial={false}
                  animate={{ scaleX: (100 - owedPct) / 100 }}
                  transition={SNAPPY_SPRING}
                />
              </>
            ) : (
              <div className="h-full w-full bg-warm-stone rounded-full" />
            )}
          </div>

          {/* Owed / Owe Tiles */}
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 bg-alabaster border border-warm-stone rounded-lg p-3">
              <span className="text-label-sm text-light-on-surface-muted block">
                Owed to you
              </span>
              <CurrencyText
                amount={totalOwedToYou}
                className="text-[clamp(0.8125rem,0.72rem+0.45vw,0.9375rem)] font-semibold text-light-success mt-0.5 block"
              />
            </div>
            <div className="min-w-0 bg-alabaster border border-warm-stone rounded-lg p-3">
              <span className="text-label-sm text-light-on-surface-muted block">
                You owe
              </span>
              <CurrencyText
                amount={totalYouOwe}
                className="text-[clamp(0.8125rem,0.72rem+0.45vw,0.9375rem)] font-semibold text-light-error mt-0.5 block"
              />
            </div>
          </div>

          {compactTransfersToggle && !showSettlementsList && (
            <button
              type="button"
              aria-expanded={transfersExpanded}
              onClick={() => setTransfersExpanded((prev) => !prev)}
              className="w-full min-h-[44px] pt-3 border-t border-warm-stone flex items-center justify-between gap-2 text-left rounded-lg cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <span className="text-label-sm font-semibold text-light-on-surface">
                {simplifyDebts ? "Simplified settlements" : "Direct balances"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-mono-sm font-mono tabular-mono text-light-on-surface-muted">
                <span>
                  {actionableDebts.length}{" "}
                  {actionableDebts.length === 1 ? "transfer" : "transfers"}
                </span>
                <Icon
                  name={transfersExpanded ? "expand_less" : "expand_more"}
                  size={16}
                />
              </span>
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
          className="mt-4"
        />
      )}

      <div
        className={`grid ${
          showList
            ? "grid-rows-[1fr] opacity-100 mt-4"
            : "grid-rows-[0fr] opacity-0 pointer-events-none"
        } transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)]`}
      >
        <div className="min-h-0 overflow-hidden" inert={!showList}>
          <section
            aria-label="Actionable transfers"
            aria-hidden={!showList}
            className="space-y-3"
          >
            {compactTransfersToggle ? (
              <p className="text-label-sm text-light-on-surface-muted px-0.5">
                {simplifyDebts
                  ? "Fewest payments to settle everyone up"
                  : "Individual balances from each expense"}
              </p>
            ) : (
              <div className="flex items-start justify-between gap-2 px-0.5">
                <div>
                  <h2 className="text-label-lg font-semibold text-light-on-surface">
                    {simplifyDebts ? "Simplified settlements" : "Direct balances"}
                  </h2>
                  <p className="text-caption leading-4 text-light-on-surface-muted mt-0.5">
                    {simplifyDebts
                      ? "Fewest payments to settle everyone up"
                      : "Individual balances from each expense"}
                  </p>
                </div>
                <span className="text-mono-sm font-mono tabular-mono text-light-on-surface-muted shrink-0">
                  {actionableDebts.length}{" "}
                  {actionableDebts.length === 1 ? "transfer" : "transfers"}
                </span>
              </div>
            )}

            {actionableDebts.length === 0 ? (
              <div className="bg-light-surface-card border border-dashed border-warm-stone rounded-xl py-8 px-4 text-center space-y-2">
                <Icon name="check_circle" size={22} className="mx-auto text-light-success" />
                <p className="text-label-lg font-semibold text-light-on-surface">
                  All settled up
                </p>
                <p className="text-label-sm text-light-on-surface-muted">
                  No pending balances to clear.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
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
                    const canSettle = hasAccess && remainingToSettle >= 0.01;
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
                      Math.round(edge.amount * 100) >= 100 &&
                      !groupBalancesById.get(groupId)?.["__archived__"] &&
                      isTokenForUser(tokens[groupId], currentUserId, true);
                    const nudgeKey = `${groupId}:${edge.from}`;
                    const cooldownAt = sentNudgeCooldowns[nudgeKey];
                    const isReminded =
                      typeof cooldownAt === "number" &&
                      Date.now() - cooldownAt < NUDGE_COOLDOWN_MS;
                    const isReminding = remindingKey === nudgeKey;

                    return (
                      <motion.div
                        key={`${groupId}-${edge.from}-${edge.to}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={FADE_TRANSITION}
                        className="bg-light-surface-card border border-warm-stone rounded-xl p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-label-lg font-semibold text-light-on-surface flex items-center gap-1.5 flex-wrap">
                              <span>{fromLabel}</span>
                              <span aria-hidden="true" className="text-light-on-surface-muted">
                                →
                              </span>
                              <span>{toLabel}</span>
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

                        {pendingAmt >= 0.01 && (
                          <p className="text-caption text-on-amber-tint bg-amber-tint border border-amber/30 rounded-lg px-2.5 py-1.5">
                            <span className="tabular-mono">{formatINR(pendingAmt)}</span>{" "}
                            pending confirmation
                            {toYou ? " — confirm it above" : ""}
                          </p>
                        )}

                        {canSettle && (
                          <button
                            type="button"
                            onClick={() =>
                              onSettleEdge(
                                remainingToSettle < edge.amount
                                  ? { ...edge, amount: remainingToSettle }
                                  : edge,
                                groupId
                              )
                            }
                            className="w-full min-h-[48px] md:min-h-[40px] px-4 rounded-full bg-obsidian text-on-obsidian text-label-sm font-semibold transition-transform duration-100 active:scale-[0.98] hover:opacity-90 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                          >
                            {remainingToSettle < edge.amount
                              ? `Settle up (${formatINR(remainingToSettle)})`
                              : "Settle up"}
                          </button>
                        )}

                        {/* Record + Remind share one row so the card stays compact on phones. */}
                        {(showRecordReceived || canRemind) && (
                          <div className="flex items-center justify-end gap-2">
                            {showRecordReceived && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSettleEdge(
                                    maxReceivable < edge.amount
                                      ? { ...edge, amount: maxReceivable }
                                      : edge,
                                    groupId
                                  )
                                }
                                className="flex-1 min-w-0 min-h-[48px] md:min-h-[40px] px-4 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface text-label-sm font-semibold transition-transform duration-100 active:scale-[0.98] hover:bg-light-surface-subtle cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                              >
                                Record payment received
                              </button>
                            )}
                            {canRemind && (
                              <button
                                type="button"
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
                                className="shrink-0 min-h-[48px] md:min-h-[40px] px-3.5 rounded-full bg-light-surface-subtle border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-warm-stone/40 disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer inline-flex items-center gap-1.5 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                              >
                                <Icon name="notifications" size={14} />
                                <span>
                                  {isReminding
                                    ? "Sending..."
                                    : isReminded
                                      ? "Reminded (24h)"
                                      : "Remind"}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {hasAccess && !canSettle && pendingAmt < 0.01 && (
                          <p className="text-caption leading-4 text-light-on-surface-muted bg-alabaster border border-warm-stone rounded-lg px-2.5 py-2">
                            Covered by group net balance — enable Simplified Debts to
                            settle net totals.
                          </p>
                        )}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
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
            <article className="bg-light-surface-card border border-warm-stone rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full bg-amber shrink-0"
                  aria-hidden="true"
                />
                <h2 className="text-title-md font-semibold text-light-on-surface">
                  Saved Offline
                </h2>
              </div>
              <p className="text-body-sm text-light-on-surface-muted">
                {pendingQueue.length > 0
                  ? `${pendingQueue.length} local ${
                      pendingQueue.length === 1 ? "change is" : "changes are"
                    } saved on this device and will sync automatically once you're back online.`
                  : "You're offline right now. Any changes you make will be saved on this device and sync automatically once you're back online."}
              </p>
              {pendingQueue.length > 0 && (
                <Button
                  variant="primary"
                  onClick={() => void flushQueue()}
                  disabled={!isOnline}
                  loading={isSyncingQueue}
                  loadingText="Syncing..."
                  className="w-full min-h-[44px]"
                >
                  Sync Now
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
          <article className="bg-light-surface-card border border-warm-stone rounded-xl p-5 space-y-2">
            <h2 className="text-title-md font-semibold text-light-on-surface">
              1-on-1 Balances
            </h2>
            <p className="text-body-sm text-light-on-surface-muted">
              Select any friend to inspect shared group balances.
            </p>
          </article>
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
          <article className="bg-light-surface-card border border-warm-stone rounded-xl p-4 md:p-5 space-y-3 md:space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-light-surface-subtle border border-warm-stone flex items-center justify-center text-body-sm font-semibold text-light-on-surface shrink-0">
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

            <div className="bg-alabaster border border-warm-stone rounded-lg p-3 flex items-center justify-between gap-2">
              <span className="text-label-sm text-light-on-surface-muted">
                1-on-1 Net
              </span>
              {Math.abs(totalFriendNet) < 0.01 ? (
                <span className="text-label-sm font-semibold text-light-success">
                  Settled up
                </span>
              ) : (
                <CurrencyText
                  amount={totalFriendNet}
                  showSign
                  semantic
                  className="text-mono-md font-semibold"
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
                className="w-full min-h-[44px]"
              >
                Split expense
              </Button>
            )}
          </article>

          <article className="bg-light-surface-card border border-warm-stone rounded-xl p-5 space-y-3">
            <h3 className="text-body-sm font-semibold text-light-on-surface">
              Balances by group
            </h3>
            {groupRows.length === 0 ? (
              <p className="text-label-sm text-light-on-surface-muted">
                No shared groups yet.
              </p>
            ) : (
              <div className="divide-y divide-warm-stone">
                {groupRows.map(({ group, net }) => {
                  const canSettle =
                    net < -0.01 &&
                    !group.archivedAt &&
                    isTokenForUser(tokens[group.id], currentUserId, true);
                  const canRemindFriend =
                    Math.round(net * 100) >= 100 &&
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
                      className="py-2.5 first:pt-0 last:pb-0 space-y-2"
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
                            className="!min-h-[44px] md:!min-h-[32px] !px-2.5 text-caption"
                          >
                            {friendReminded ? "Reminded (24h)" : "Remind"}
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
                            className="!min-h-[44px] md:!min-h-[32px] !px-2.5 text-caption"
                          >
                            Settle
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={openGroup}
                          className="!min-h-[44px] md:!min-h-[32px] !px-2.5 text-caption"
                        >
                          Open
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </article>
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
