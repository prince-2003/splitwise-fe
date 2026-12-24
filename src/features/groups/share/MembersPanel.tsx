import { directLedgerConversionMessage } from "@/domain/directLedger";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { MemberRow } from "@/features/groups/share/MemberRow";
import type { MemberActions } from "@/features/groups/share/useMemberActions";
import type { MemberRowData } from "@/features/groups/share/useMemberRows";

interface MembersPanelProps {
  groupId: string;
  memberRows: MemberRowData[];
  actions: MemberActions;
  visibleOnMobile: boolean;
  currentUserId: string;
  isOwner: boolean;
  isDirectGroup: boolean;
  directFriendName: string;
  hasWriteAccess: boolean;
  onClose: () => void;
  onAddMember?: (groupId: string) => void;
  onRecoverMember?: (personId: string, name: string) => void;
}

export function MembersPanel({
  groupId,
  memberRows,
  actions,
  visibleOnMobile,
  currentUserId,
  isOwner,
  isDirectGroup,
  directFriendName,
  hasWriteAccess,
  onClose,
  onAddMember,
  onRecoverMember,
}: MembersPanelProps) {
  const { confirmingConversion, setConfirmingConversion } = actions;

  return (
    <div
      className={`${
        visibleOnMobile ? "flex" : "hidden md:flex"
      } md:col-span-7 flex-col gap-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-label-sm text-light-on-surface-muted">
          Members ({memberRows.length})
        </h3>
        {hasWriteAccess && onAddMember && (
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              if (isDirectGroup) {
                setConfirmingConversion(true);
                return;
              }
              onClose();
              onAddMember(groupId);
            }}
          >
            <Icon name="person_add" size={14} />
            <span>{isDirectGroup ? "Add people" : "Add member"}</span>
          </Button>
        )}
      </div>

      {isDirectGroup && confirmingConversion && hasWriteAccess && onAddMember && (
        <div
          role="alertdialog"
          aria-label="Turn this 1:1 into a group"
          className="bg-light-surface-subtle rounded-xl p-3.5 space-y-3"
        >
          <p className="text-body-sm text-light-on-surface">
            {directLedgerConversionMessage(directFriendName)}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setConfirmingConversion(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setConfirmingConversion(false);
                onClose();
                onAddMember(groupId);
              }}
            >
              Continue
            </Button>
          </div>
        </div>
      )}

      <div className="bg-light-surface-subtle rounded-xl divide-y divide-warm-stone max-h-[380px] overflow-y-auto">
        {memberRows.map((m) => (
          <MemberRow
            key={m.id}
            member={m}
            actions={actions}
            currentUserId={currentUserId}
            isOwner={isOwner}
            isDirectGroup={isDirectGroup}
            hasWriteAccess={hasWriteAccess}
            onRecoverMember={onRecoverMember}
          />
        ))}
      </div>
    </div>
  );
}
