import { useAppStore } from "@/store";
import { useEffect, useState } from "react";

/** Inviting, removing and promoting members, and the 1:1 to group question. */
export function useMemberActions(groupId: string | null, initialTab: string) {
  const { sendMemberInvite, kickMember, transferOwnership, pushToast } =
    useAppStore();
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [confirmingConversion, setConfirmingConversion] = useState(false);
  const [transferringId, setTransferringId] = useState<string | null>(null);

  useEffect(() => {
    setConfirmingConversion(false);
  }, [groupId, initialTab]);

  useEffect(() => {
    setKickingId(null);
    setTransferringId(null);
  }, [groupId]);

  const handleSendInvite = async (targetPersonId: string, targetName: string) => {
    if (!groupId) return;
    setInvitingId(targetPersonId);
    try {
      await sendMemberInvite(groupId, targetPersonId, targetName);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      pushToast(
        status === 409
          ? `${targetName} has already joined. No invite link needed.`
          : err instanceof Error
            ? err.message
            : "Failed to send invite link",
        "error"
      );
    } finally {
      setInvitingId(null);
    }
  };

  const handleKick = async (targetPersonId: string) => {
    if (!groupId) return;
    setKickingId(targetPersonId);
    try {
      await kickMember(groupId, targetPersonId);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not remove member",
        "error"
      );
    } finally {
      setKickingId(null);
    }
  };

  const handleTransferOwnership = async (targetPersonId: string) => {
    if (!groupId) return;
    setTransferringId(targetPersonId);
    try {
      await transferOwnership(groupId, targetPersonId);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not transfer ownership",
        "error"
      );
    } finally {
      setTransferringId(null);
    }
  };

  return {
    invitingId,
    kickingId,
    transferringId,
    confirmingConversion,
    setConfirmingConversion,
    handleSendInvite,
    handleKick,
    handleTransferOwnership,
  };
}

export type MemberActions = ReturnType<typeof useMemberActions>;
