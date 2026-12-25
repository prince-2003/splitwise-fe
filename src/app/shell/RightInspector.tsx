import { Button } from "@/components/Button";
import { displayName, getInitials } from "@/domain/sidebarUtils";
import type { DebtEdge, Expense, Group, Person, Settlement } from "@/domain/types";
import { AccountPairingCard } from "@/features/devices/AccountPairingCard";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";
import { FriendActions } from "@/features/settlements/FriendActions";
import { FriendDetails } from "@/features/settlements/FriendDetails";
import { useAppStore } from "@/store";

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
  onAddPeopleWithFriend?: (friend: Person) => void;
  onInspectExpense?: (expense: Expense) => void;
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
  onAddPeopleWithFriend,
  onInspectExpense,
}: RightInspectorProps) {
  const {
    activeNav,
    isOnline,
    isSyncingQueue,
    pendingQueue,
    flushQueue,
    setActiveNav,
  } = useAppStore();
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

      return (
        <div className="space-y-4">
          <FriendDetails
            key={selectedFriend.id}
            friend={selectedFriend}
            groups={groups}
            expenses={expenses}
            settlements={settlements}
            onSettleEdge={onSettleEdge}
            onInspectExpense={onInspectExpense}
            onOpenGroup={(groupId) =>
              onOpenGroup ? onOpenGroup(groupId) : setActiveNav("group", groupId)
            }
            intro={(balance) => (
              <article className="bg-light-surface-card border border-warm-stone rounded-xl p-4 md:p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-light-surface-subtle flex items-center justify-center text-body-sm font-semibold text-light-on-surface shrink-0">
                    {getInitials(selectedFriend.name)}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-title-md font-semibold text-light-on-surface truncate">
                      {displayName(selectedFriend.name)}
                    </h2>
                    <p className="text-label-sm text-light-on-surface-muted truncate">
                      {selectedFriend.email}
                    </p>
                  </div>
                </div>
                {balance}
                <FriendActions
                  friend={selectedFriend}
                  splittingFriendId={splittingFriendId}
                  onSplit={onSplitWithFriend}
                  onAddPeople={onAddPeopleWithFriend}
                />
              </article>
            )}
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
