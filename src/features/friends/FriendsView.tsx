import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { directLedgerConversionMessage } from "@/core/directLedger";
import {
  formatINR,
  fromPaise,
  isAppliedSettlement,
  settlementStatusOf,
  toPaise,
} from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import type { Expense, Group, Person, Settlement } from "@/core/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";
import { SkeletonCard } from "@/ui/Skeleton";
import { LIST_SPRING, staggerDelay } from "@/ui/motion";

export interface FriendsViewProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  selectedFriend?: Person | null;
  splittingFriendId?: string | null;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onAddFriend: () => void;
  onSplitWithFriend: (friend: Person) => void;
  onSelectFriend?: (friend: Person) => void;
  /** "Add people" from the 1:1 with this friend (converts the 1:1 into a group). */
  onAddPeopleWithFriend?: (friend: Person) => void;
}

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function FriendsView({
  groups,
  people,
  expenses,
  settlements,
  selectedFriend = null,
  splittingFriendId = null,
  isLoading = false,
  error = null,
  onRetry,
  onAddFriend,
  onSplitWithFriend,
  onSelectFriend,
  onAddPeopleWithFriend,
}: FriendsViewProps) {
  const [confirmAddForId, setConfirmAddForId] = useState<string | null>(null);
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);

  const currentUserId = currentUser?.id ?? "";

  const accessibleGroupIds = useMemo(
    () =>
      new Set(
        groups
          .filter((g) => isTokenForUser(tokens[g.id], currentUserId))
          .map((g) => g.id)
      ),
    [groups, tokens, currentUserId]
  );

  const friendBalances = useMemo(() => {
    const balancesPaise: Record<string, number> = {};
    for (const p of people) {
      if (p.id !== currentUserId) balancesPaise[p.id] = 0;
    }

    for (const e of expenses) {
      if (!accessibleGroupIds.has(e.groupId)) continue;
      if (e.paidBy === currentUserId) {
        for (const s of e.splits) {
          if (s.personId !== currentUserId) {
            balancesPaise[s.personId] =
              (balancesPaise[s.personId] ?? 0) + toPaise(s.share);
          }
        }
      } else {
        const mySplit = e.splits.find((s) => s.personId === currentUserId);
        if (mySplit) {
          balancesPaise[e.paidBy] =
            (balancesPaise[e.paidBy] ?? 0) - toPaise(mySplit.share);
        }
      }
    }

    for (const st of settlements) {
      if (!accessibleGroupIds.has(st.groupId)) continue;
      // Pending/rejected/cancelled/voided settlements never moved money.
      if (!isAppliedSettlement(st)) continue;
      if (st.from === currentUserId) {
        balancesPaise[st.to] =
          (balancesPaise[st.to] ?? 0) + toPaise(st.amount);
      } else if (st.to === currentUserId) {
        balancesPaise[st.from] =
          (balancesPaise[st.from] ?? 0) - toPaise(st.amount);
      }
    }

    const balances: Record<string, number> = {};
    for (const [id, paise] of Object.entries(balancesPaise)) {
      balances[id] = fromPaise(paise);
    }
    return balances;
  }, [people, expenses, settlements, accessibleGroupIds, currentUserId]);

  /** Per friend: ₹ awaiting confirmation between you and them (either direction). */
  const pendingByFriend = useMemo(() => {
    const paise: Record<string, number> = {};
    for (const st of settlements) {
      if (!accessibleGroupIds.has(st.groupId)) continue;
      if (settlementStatusOf(st) !== "pending") continue;
      const other =
        st.from === currentUserId ? st.to : st.to === currentUserId ? st.from : null;
      if (!other) continue;
      paise[other] = (paise[other] ?? 0) + toPaise(st.amount);
    }
    return paise;
  }, [settlements, accessibleGroupIds, currentUserId]);

  const friends = useMemo(
    () => people.filter((p) => p.id !== currentUserId && !p.deleted),
    [people, currentUserId]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-headline-lg font-bold text-light-on-surface">
            Friends
          </h1>
          <p className="hidden md:block text-body-sm text-light-on-surface-muted">
            Cross-group balances &amp; 1-on-1 splits
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={onAddFriend}
          className="md:min-h-[42px] px-3.5 sm:px-5 shrink-0"
        >
          <Icon name="add" size={18} />
          <span>Add friend</span>
        </Button>
      </header>

      {/* Friends List: 1-col mobile/tablet / 2-col desktop */}
      {error && friends.length === 0 ? (
        <Card variant="coral" padding="lg" role="alert" className="py-8 px-5 text-center space-y-3">
          <Icon name="warning" size={22} className="mx-auto text-on-coral-tint" />
          <div className="space-y-1">
            <p className="text-title-md font-semibold">
              Could not load your friends
            </p>
            <p className="text-body-sm opacity-90 max-w-md mx-auto">
              {error}
            </p>
          </div>
          {onRetry && (
            <div>
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Try again
              </Button>
            </div>
          )}
        </Card>
      ) : isLoading && friends.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : friends.length === 0 ? (
        <Card
          variant="elevated"
          padding="lg"
          className="py-12 px-5 text-center space-y-3"
        >
          <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
            <Icon name="group" size={20} />
          </div>
          <p className="text-title-md font-semibold text-light-on-surface">
            No friends added yet
          </p>
          <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
            Add a friend or create a group to track 1-on-1 splits across trips
            and bills.
          </p>
          <div>
            <Button variant="primary" size="sm" onClick={onAddFriend}>
              <Icon name="person_add" size={16} />
              <span>Add friend</span>
            </Button>
          </div>
        </Card>
      ) : (
        <section
          aria-label="Friends list"
          className="grid grid-cols-1 lg:grid-cols-2 gap-3"
        >
          {friends.map((friend, idx) => {
            const net =
              Math.round((friendBalances[friend.id] ?? 0) * 100) / 100;
            const isSelected = selectedFriend?.id === friend.id;

            return (
              <motion.div
                key={friend.id}
                initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={
                  idx < 6
                    ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                    : { duration: 0 }
                }
              >
                <article
                  className={`h-full overflow-hidden bg-light-surface-card rounded-xl p-3.5 sm:p-4 md:p-5 flex items-center justify-between gap-3 transition-colors ${
                    isSelected
                      ? "border border-obsidian ring-1 ring-obsidian/15"
                      : "border border-warm-stone hover:border-light-outline-strong"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFriend?.(friend)}
                    aria-pressed={isSelected}
                    className="flex items-center gap-3 min-w-0 flex-1 rounded-lg text-left cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-light-surface-subtle border border-warm-stone flex items-center justify-center shrink-0">
                      <span className="text-label-lg font-semibold text-light-on-surface">
                        {getInitials(friend.name)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-title-md font-semibold text-light-on-surface truncate">
                        {friend.name}
                      </h2>
                      {friend.email && (
                        <p className="text-body-sm text-light-on-surface-muted truncate">
                          {friend.email}
                        </p>
                      )}
                      <p className="mt-0.5">
                        {net > 0.01 ? (
                          <span className="font-mono text-mono-sm text-light-success tabular-mono">
                            owes you{" "}
                            <span className="whitespace-nowrap">
                              {formatINR(net)}
                            </span>
                          </span>
                        ) : net < -0.01 ? (
                          <span className="font-mono text-mono-sm text-light-error tabular-mono">
                            you owe{" "}
                            <span className="whitespace-nowrap">
                              {formatINR(Math.abs(net))}
                            </span>
                          </span>
                        ) : (
                          <span className="text-label-sm font-semibold text-light-success">
                            Settled up
                          </span>
                        )}
                      </p>
                      {(pendingByFriend[friend.id] ?? 0) > 0 && (
                        <p className="text-caption text-on-amber-tint mt-0.5">
                          <span className="tabular-mono">
                            {formatINR(fromPaise(pendingByFriend[friend.id]))}
                          </span>{" "}
                          pending confirmation
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {onAddPeopleWithFriend && (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Add people with ${friend.name}`}
                        title="Add people"
                        disabled={!!splittingFriendId}
                        onClick={() =>
                          setConfirmAddForId((cur) =>
                            cur === friend.id ? null : friend.id
                          )
                        }
                        className="min-h-[48px] md:min-h-[40px] px-3 bg-alabaster"
                      >
                        <Icon name="person_add" size={16} />
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!!splittingFriendId}
                      loading={splittingFriendId === friend.id}
                      loadingText="Opening..."
                      onClick={() => onSplitWithFriend(friend)}
                      className="min-h-[48px] md:min-h-[40px] px-4 bg-alabaster"
                    >
                      Split
                    </Button>
                  </div>
                </article>
                {onAddPeopleWithFriend && confirmAddForId === friend.id && (
                  <div
                    role="alertdialog"
                    aria-label={`Turn your 1:1 with ${friend.name} into a group`}
                    className="mt-2 bg-alabaster border border-warm-stone rounded-xl p-3.5 space-y-3"
                  >
                    <p className="text-body-sm text-light-on-surface">
                      {directLedgerConversionMessage(friend.name)}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setConfirmAddForId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setConfirmAddForId(null);
                          onAddPeopleWithFriend(friend);
                        }}
                      >
                        Continue
                      </Button>
                    </div>
                  </div>
                )}
              </motion.div>
            );
          })}
        </section>
      )}
    </div>
  );
}
