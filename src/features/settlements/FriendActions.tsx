import { useState } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { directLedgerConversionMessage } from "@/domain/directLedger";
import type { Person } from "@/domain/types";

export interface FriendActionsProps {
  friend: Person;
  splittingFriendId?: string | null;
  onSplit?: (friend: Person) => void;
  /** Turns the 1:1 with this friend into a group, after a confirmation. */
  onAddPeople?: (friend: Person) => void;
}

/** "Split expense" and "Add people" for one friend: phone sheet and desktop side panel. */
export function FriendActions({ friend, splittingFriendId, onSplit, onAddPeople }: FriendActionsProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {onSplit && (
          <Button
            variant="primary"
            onClick={() => onSplit(friend)}
            disabled={!!splittingFriendId}
            loading={splittingFriendId === friend.id}
            loadingText="Opening..."
            className="flex-1 min-h-tap-lg md:min-h-control whitespace-nowrap"
          >
            <Icon name="add" size={17} />
            <span>Split expense</span>
          </Button>
        )}
        {onAddPeople && (
          <Button
            variant="secondary"
            onClick={() => setConfirming(true)}
            disabled={!!splittingFriendId || confirming}
            className="flex-1 min-h-tap-lg md:min-h-control whitespace-nowrap"
          >
            <Icon name="person_add" size={17} />
            <span>Add people</span>
          </Button>
        )}
      </div>
      {onAddPeople && confirming && (
        <div
          role="alertdialog"
          aria-label="Turn this 1:1 into a group"
          className="bg-light-surface-subtle rounded-xl p-3.5 space-y-3"
        >
          <p className="text-body-sm text-light-on-surface">
            {directLedgerConversionMessage(friend.name)}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setConfirming(false);
                onAddPeople(friend);
              }}
            >
              Continue
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
