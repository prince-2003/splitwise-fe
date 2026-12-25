import { displayName } from "@/domain/sidebarUtils";
import { friendBalance } from "@/domain/ledger/plan";
import { useMemo } from "react";
import { motion } from "motion/react";
import {
  fromPaise,
  settlementStatusOf,
  toPaise,
} from "@/domain/ledger/balances";
import { formatINR } from "@/domain/ledger/format";
import { isTokenForUser, useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { SkeletonCard } from "@/components/Skeleton";
import { LIST_SPRING, staggerDelay } from "@/components/motion";

export interface FriendsViewProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  selectedFriend?: Person | null;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onAddFriend: () => void;
  onSelectFriend?: (friend: Person) => void;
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
  isLoading = false,
  error = null,
  onRetry,
  onAddFriend,
  onSelectFriend,
}: FriendsViewProps) {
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

  // The same plan as each group page, added up per friend.
  const { friendBalances, waitingFriends } = useMemo(() => {
    const paise: Record<string, number> = {};
    const waiting = new Set<string>();
    for (const g of groups) {
      if (!accessibleGroupIds.has(g.id)) continue;
      const gExp = expenses.filter((e) => e.groupId === g.id);
      const gSet = settlements.filter((st) => st.groupId === g.id);
      for (const id of g.memberIds) {
        if (id === currentUserId) continue;
        const b = friendBalance(g, gExp, gSet, currentUserId, id);
        paise[id] = (paise[id] ?? 0) + toPaise(b.net);
        if (b.waiting) waiting.add(id);
      }
    }
    return {
      friendBalances: Object.fromEntries(Object.entries(paise).map(([id, p]) => [id, p / 100])),
      waitingFriends: waiting,
    };
  }, [groups, expenses, settlements, accessibleGroupIds, currentUserId]);

  /** Per friend: ₹ you sent them, and ₹ they sent you, still awaiting confirmation. */
  const pendingByFriend = useMemo(() => {
    const paise: Record<string, { sent: number; received: number }> = {};
    for (const st of settlements) {
      if (!accessibleGroupIds.has(st.groupId)) continue;
      if (settlementStatusOf(st) !== "pending") continue;
      const other =
        st.from === currentUserId ? st.to : st.to === currentUserId ? st.from : null;
      if (!other) continue;
      const totals = (paise[other] ??= { sent: 0, received: 0 });
      totals[st.from === currentUserId ? "sent" : "received"] += toPaise(st.amount);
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
        <h1 className="text-headline-lg font-bold text-light-on-surface">
          Friends
        </h1>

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
          <div className="w-11 h-11 rounded-full bg-light-surface-subtle flex items-center justify-center mx-auto text-light-on-surface-muted">
            <Icon name="group" size={20} />
          </div>
          <p className="text-title-md font-semibold text-light-on-surface">
            No friends yet
          </p>
          <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
            Add a friend to split 1-on-1.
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
          className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone overflow-hidden"
        >
          {friends.map((friend, idx) => {
            const net =
              Math.round((friendBalances[friend.id] ?? 0) * 100) / 100;
            const isSelected = selectedFriend?.id === friend.id;
            const pending = pendingByFriend[friend.id];
            const notes = [
              pending?.sent ? `${formatINR(fromPaise(pending.sent))} sent` : null,
              pending?.received ? `${formatINR(fromPaise(pending.received))} pending` : null,
            ].filter(Boolean);
            const status =
              net > 0.01
                ? "Owes you"
                : net < -0.01
                  ? "You owe"
                  : waitingFriends.has(friend.id) && notes.length === 0
                    ? "Waiting for confirmation"
                    : waitingFriends.has(friend.id)
                      ? null
                      : "Settled up";

            return (
              <motion.button
                key={friend.id}
                type="button"
                onClick={() => onSelectFriend?.(friend)}
                aria-pressed={isSelected}
                initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={
                  idx < 6
                    ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                    : { duration: 0 }
                }
                className={`flex w-full items-center gap-3 px-3.5 py-3 sm:px-4 min-h-16 text-left cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-obsidian ${
                  isSelected ? "bg-light-surface-subtle" : "hover:bg-light-surface-subtle"
                }`}
              >
                <span className="w-10 h-10 rounded-full bg-light-surface-subtle flex items-center justify-center shrink-0 text-label-lg font-semibold text-light-on-surface">
                  {getInitials(friend.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <h2 className="text-title-md font-semibold text-light-on-surface truncate">
                    {displayName(friend.name)}
                  </h2>
                  {notes.length > 0 && (
                    <span className="block text-label-sm text-on-amber-tint">
                      <span className="inline-block w-1.5 h-1.5 mr-1 align-middle rounded-full bg-amber" aria-hidden="true" />
                      {notes.join(" · ")}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right">
                  {Math.abs(net) > 0.01 && (
                    <span
                      className={`block text-mono-md font-semibold ${net > 0 ? "text-light-success" : "text-light-error"}`}
                    >
                      {formatINR(Math.abs(net))}
                    </span>
                  )}
                  {status && <span className="block text-label-sm text-light-on-surface-muted">{status}</span>}
                </span>
                <Icon name="chevron_right" size={18} className="shrink-0 text-light-on-surface-muted" />
              </motion.button>
            );
          })}
        </section>
      )}
    </div>
  );
}
