import { BottomSheet } from "@/components/BottomSheet";
import { displayName, getInitials } from "@/domain/sidebarUtils";
import type { DebtEdge, Expense, Group, Person, Settlement } from "@/domain/types";
import { FriendActions } from "@/features/settlements/FriendActions";
import { FriendDetails } from "@/features/settlements/FriendDetails";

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
  return (
    <BottomSheet
      isOpen={!!friend}
      onClose={onClose}
      title={friend ? displayName(friend.name) : "Friend details"}
      subtitle={friend?.email || undefined}
      maxWidthClass="md:max-w-[500px]"
    >
      {friend && (
        <div className="p-4 sm:p-5 space-y-4">
          <FriendDetails
            key={friend.id}
            friend={friend}
            groups={groups}
            expenses={expenses}
            settlements={settlements}
            onSettleEdge={(edge, groupId) => {
              onClose();
              onSettleEdge(edge, groupId);
            }}
            onOpenGroup={(groupId) => {
              onClose();
              onOpenGroup(groupId);
            }}
            onInspectExpense={(expense) => {
              onClose();
              onInspectExpense(expense);
            }}
            intro={(balance) => (
              <div className="space-y-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-light-surface-subtle flex items-center justify-center text-label-lg font-semibold text-light-on-surface shrink-0">
                    {getInitials(friend.name)}
                  </div>
                  <div className="min-w-0 flex-1">{balance}</div>
                </div>
                <FriendActions
                  friend={friend}
                  splittingFriendId={splittingFriendId}
                  onSplit={(f) => {
                    onClose();
                    onSplitWithFriend(f);
                  }}
                  onAddPeople={
                    onAddPeople &&
                    ((f) => {
                      onClose();
                      onAddPeople(f);
                    })
                  }
                />
              </div>
            )}
          />
        </div>
      )}
    </BottomSheet>
  );
}
