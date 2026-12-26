import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  countingPending,
  pendingSettlementAmount,
} from "@/domain/ledger/balances";
import {
  computeGroupBalancesWithKitty,
  kittyNoteFor,
} from "@/domain/ledger/kitty";
import { paymentPlan } from "@/domain/ledger/plan";
import { HowThisAddsUp } from "@/features/settlements/HowThisAddsUp";
import { formatINR } from "@/domain/ledger/format";
import type { KittySetAside } from "@/domain/ledger/kitty";
import { readGuestSecret } from "@/lib/storageConstants";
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
import { EmptyArt } from "@/components/EmptyArt";
import { RingingBell } from "@/components/RingingBell";
import { Icon } from "@/components/Icon";
import { FADE_TRANSITION } from "@/components/motion";
import {
  PendingSettlementsList,
} from "@/features/settlements/PendingSettlements";

/** Shared by the reminder buttons here and in the friend side panel. */
export const NUDGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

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
  let awaitingConfirmation = false;
  const groupBalancesById = new Map<string, Record<string, number>>();
  const kittyNotes: { groupName: string; kitty: KittySetAside }[] = [];

  for (const g of scopedGroups) {
    const gExp = expenses.filter((e) => e.groupId === g.id);
    const gSet = settlements.filter((s) => s.groupId === g.id);
    const { kitty } = computeGroupBalancesWithKitty(g, gExp, gSet);
    if (kitty.setAsidePaise > 0) kittyNotes.push({ groupName: g.name, kitty });
    // What is owed comes from confirmed payments; what to pay next also counts pending ones.
    const sent = countingPending(gSet);
    const planBalances = computeGroupBalancesWithKitty(g, gExp, sent).balances;
    if (g.archivedAt) {
      planBalances["__archived__"] = 1;
    }
    groupBalancesById.set(g.id, planBalances);

    const mine = (edge: DebtEdge) =>
      inGroup || edge.from === currentUserId || edge.to === currentUserId;
    const planned = paymentPlan(g, gExp, sent).filter(mine);
    for (const edge of planned) {
      actionableDebts.push({ edge, groupId: g.id, groupName: g.name });
    }

    const owed = paymentPlan(g, gExp, gSet);
    if (planned.length === 0 && owed.some(mine)) awaitingConfirmation = true;
    for (const edge of owed) {
      if (currentUserId && edge.to === currentUserId) {
        totalOwedToYou += edge.amount;
      }
      if (currentUserId && edge.from === currentUserId) {
        totalYouOwe += edge.amount;
      }
    }
  }

  totalOwedToYou = Math.round(totalOwedToYou * 100) / 100;
  totalYouOwe = Math.round(totalYouOwe * 100) / 100;
  const netTotal = Math.round((totalOwedToYou - totalYouOwe) * 100) / 100;
  const sumVolume = totalOwedToYou + totalYouOwe;

  const isGuestGroupView =
    !currentUser && activeNav === "group" && !!activeGroupId;

  // The breakdown offers the same payments as the list below.
  const canPay = (edge: DebtEdge, groupId: string) =>
    edge.from === currentUserId &&
    !groupBalancesById.get(groupId)?.["__archived__"] &&
    isTokenForUser(tokens[groupId], currentUserId, true) &&
    // A deleted account can never confirm a payment.
    !personById(edge.to)?.deleted;
  // Yours first: it is the one you came to act on.
  const isMine = (e: DebtEdge) => Number(e.from === currentUserId || e.to === currentUserId);
  actionableDebts.sort((a, b) => isMine(b.edge) - isMine(a.edge));

  // A payment to confirm needs you, so it goes above the list. One you are only waiting on goes below.
  const hasToConfirm = settlements.some(
    (s) => s.to === currentUserId && s.status === "pending" && scopedGroups.some((g) => g.id === s.groupId),
  );
  const pendingList = currentUser && (
    <PendingSettlementsList
      settlements={settlements}
      people={people}
      groups={groups}
      groupIds={new Set(scopedGroups.map((g) => g.id))}
      showGroupName={activeNav !== "group"}
      className="mt-5"
    />
  );

  // A few payments are listed outright; only a long list folds away.
  const collapsible = compactTransfersToggle && !showSettlementsList && actionableDebts.length > 3;
  const showList =
    showSettlementsList ||
    (compactTransfersToggle && actionableDebts.length > 0 && (!collapsible || transfersExpanded));
  const modeTitle = !inGroup
    ? "Your settlements"
    : "Suggested payments";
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

          {inGroup && currentUser && scopedGroups[0] && (
            <div>
              <HowThisAddsUp
                group={scopedGroups[0]}
                people={people}
                expenses={expenses.filter((e) => e.groupId === activeGroupId)}
                settlements={settlements.filter((s) => s.groupId === activeGroupId)}
                currentUserId={currentUserId}
                plan={actionableDebts.map((d) => d.edge)}
                canPay={(edge) => canPay(edge, scopedGroups[0].id)}
                onPay={(edge) => onSettleEdge(edge, scopedGroups[0].id)}
              />
            </div>
          )}

          {collapsible && (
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

      {hasToConfirm && pendingList}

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
                    : "Fewer payments. You may pay someone you didn't split with."}
                </p>
              ) : (
                <h2 className="text-label-lg font-semibold text-light-on-surface">
                  {modeTitle}
                </h2>
              )}
            </div>

            {actionableDebts.length === 0 && awaitingConfirmation ? (
              <p className="py-2 text-body-sm text-light-on-surface-muted text-center">
                Waiting for confirmation
              </p>
            ) : actionableDebts.length === 0 ? (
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
                    // Amounts already recorded by the payer and awaiting the receiver's
                    // confirmation: don't prompt to pay them twice.
                    const pendingAmt = pendingSettlementAmount(
                      settlements,
                      groupId,
                      edge.from,
                      edge.to
                    );
                    // A deleted account can never confirm a payment.
                    const payeeDeleted = fromYou && Boolean(toPerson?.deleted);
                    const canSettle = canPay(edge, groupId);
                    // Receiver can record a payment they got outside Splitr (confirmed at once).
                    const canRecordReceived =
                      toYou &&
                      !groupBalancesById.get(groupId)?.["__archived__"] &&
                      isTokenForUser(tokens[groupId], currentUserId, true);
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

                    const hasActions = canSettle || canRecordReceived || canRemind;
                    const actions = hasActions && (
                      <div className="flex items-center justify-end gap-1.5 shrink-0 ml-auto">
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
                          <RingingBell rung={isReminded} />
                          <span>
                            {isReminding
                              ? "Sending..."
                              : isReminded
                                ? "Reminded"
                                : "Remind"}
                          </span>
                        </Button>
                      )}
                      {canRecordReceived && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onSettleEdge(edge, groupId)}
                          className="md:!min-h-control-sm !px-3"
                        >
                          Mark received
                        </Button>
                      )}
                      {canSettle && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onSettleEdge(edge, groupId)}
                          className="md:!min-h-control-sm !px-3.5"
                        >
                          Settle up
                        </Button>
                      )}
                      </div>
                    );
                    const showGroup = activeNav !== "group";
                    // One button fits beside the amount; two need a row of their own.
                    const inline =
                      !showGroup && [canSettle, canRecordReceived, canRemind].filter(Boolean).length === 1;

                    return (
                      <motion.div
                        key={`${groupId}-${edge.from}-${edge.to}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={FADE_TRANSITION}
                        className="px-3.5 py-3 space-y-1"
                      >
                        <div
                          className={`flex justify-between gap-2 ${inline ? "items-center" : "items-baseline"}`}
                        >
                          <p className="min-w-0 flex-1 flex items-baseline text-label-lg font-semibold text-light-on-surface">
                            <span className="truncate">
                            {fromLabel}
                            <span aria-hidden="true" className="text-light-on-surface-muted font-normal">
                              {" → "}
                            </span>
                            <span className="sr-only"> to </span>
                            {toLabel}
                            </span>
                            {pendingAmt >= 0.01 && (
                              <span className="ml-2 shrink-0 text-label-sm font-normal text-on-amber-tint">
                                <span className="inline-block w-1.5 h-1.5 mr-1 align-middle rounded-full bg-amber" aria-hidden="true" />
                                {`${formatINR(pendingAmt)} ${fromYou ? "sent" : "pending"}`}
                              </span>
                            )}
                          </p>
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
                          {inline && actions}
                        </div>

                        {payeeDeleted && (
                          <p className="text-label-sm text-light-on-surface-muted">
                            This person deleted their account, so they can&apos;t confirm a payment.
                          </p>
                        )}
                        {(showGroup || (!inline && actions)) && (
                          <div className="flex items-center justify-between gap-2">
                            {showGroup && (
                              <p className="min-w-0 text-label-sm text-light-on-surface-muted truncate">
                                {groupName}
                              </p>
                            )}
                            {!inline && actions}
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

      {!hasToConfirm && pendingList}
    </div>
  );
}
