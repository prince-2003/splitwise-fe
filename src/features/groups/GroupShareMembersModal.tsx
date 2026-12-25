import { isDirectLedger } from "@/domain/directLedger";
import { isTokenForUser, useAppStore } from "@/store";
import { BottomSheet } from "@/components/BottomSheet";
import { useSharedSplitrData } from "@/lib/useSplitrData";
import { GroupSettingsTab } from "@/features/groups/share/GroupSettingsTab";
import { InviteSharePanel } from "@/features/groups/share/InviteSharePanel";
import { MembersPanel } from "@/features/groups/share/MembersPanel";
import { SectionSwitcher } from "@/features/groups/share/SectionSwitcher";
import {
  useGroupSettingsForm,
} from "@/features/groups/share/useGroupSettingsForm";
import { useInviteLink } from "@/features/groups/share/useInviteLink";
import { useMemberActions } from "@/features/groups/share/useMemberActions";
import { useMemberRows } from "@/features/groups/share/useMemberRows";
import type { ShareTab } from "@/features/groups/share/SectionSwitcher";
import { useEffect, useState } from "react";

export interface GroupShareMembersModalProps {
  groupId: string | null;
  initialTab?: "share" | "members" | "settings";
  onClose: () => void;
  onAddMember?: (groupId: string) => void;
  onRecoverMember?: (personId: string, name: string) => void;
}

export function GroupShareMembersModal({
  groupId,
  initialTab = "share",
  onClose,
  onAddMember,
  onRecoverMember,
}: GroupShareMembersModalProps) {
  const { currentUser, tokens } = useAppStore();
  const { groups, people, expenses, settlements } = useSharedSplitrData();
  const [activeTab, setActiveTab] = useState<ShareTab>(initialTab);
  const group = groups.find((g) => g.id === groupId);

  useEffect(() => {
    if (!groupId) return;
    setActiveTab(initialTab);
  }, [groupId, initialTab]);

  const invite = useInviteLink(groupId);
  const actions = useMemberActions(groupId, initialTab);
  const memberRows = useMemberRows(group, people, expenses, settlements);

  const currentUserId = currentUser?.id ?? "";
  const ownerId = group ? group.owner || group.memberIds[0] : "";
  const hasWriteAccess = !!(
    groupId &&
    currentUserId &&
    isTokenForUser(tokens[groupId], currentUserId, true)
  );
  const isOwner = !!(currentUserId && ownerId === currentUserId && hasWriteAccess);
  const isDirectGroup = isDirectLedger(group);
  const directFriendName = isDirectGroup
    ? memberRows.find((r) => r.id !== currentUserId)?.name ?? ""
    : "";
  const showSettingsTab = Boolean(group && !isDirectGroup && hasWriteAccess);
  const myNet =
    memberRows.find((r) => r.id === currentUserId)?.net ?? 0;
  const isMyBalanceSettled = Math.abs(myNet) < 0.01;

  const settings = useGroupSettingsForm({
    groupId,
    group,
    ownerId,
    people,
    expenses,
    onClose,
  });

  return (
    <BottomSheet
      isOpen={!!(groupId && group)}
      onClose={onClose}
      title={group?.name ?? ""}
      subtitle="Invite & members"
      maxWidthClass="md:max-w-[780px]"
    >
      {groupId && group && (
        <div className="p-4 sm:p-5 space-y-5">
          <SectionSwitcher
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            showSettingsTab={showSettingsTab}
            memberCount={memberRows.length}
          />

          {activeTab === "settings" && showSettingsTab ? (
            <GroupSettingsTab
              form={settings}
              isOwner={isOwner}
              isMyBalanceSettled={isMyBalanceSettled}
              ownerId={ownerId}
              currentUserId={currentUserId}
              memberRows={memberRows}
            />
          ) : (
            /* Desktop 12-Col Grid / Mobile Tab Panels */
            <div className="md:grid md:grid-cols-12 md:gap-5">
              <InviteSharePanel
                invite={invite}
                groupName={group.name}
                visibleOnMobile={activeTab === "share"}
                hasWriteAccess={hasWriteAccess}
              />
              <MembersPanel
                groupId={groupId}
                memberRows={memberRows}
                actions={actions}
                visibleOnMobile={activeTab === "members"}
                currentUserId={currentUserId}
                isOwner={isOwner}
                isDirectGroup={isDirectGroup}
                directFriendName={directFriendName}
                hasWriteAccess={hasWriteAccess}
                onClose={onClose}
                onAddMember={onAddMember}
                onRecoverMember={onRecoverMember}
              />
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
