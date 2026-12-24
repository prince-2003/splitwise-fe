import { useCallback } from "react";
import { copyToClipboard } from "@/core/clipboard";
import { useAppStore } from "@/core/store";
import type { Person } from "@/core/types";
import type { Overlays } from "@/app/useOverlays";

interface OverlayActionsContext {
  canAddExpense: boolean;
  verifiedGroupId: string | null;
  activeGroupArchivedAt: string | null | undefined;
}

/** Handlers that open expense/friend/recovery overlays from several views. */
export function useOverlayActions(
  overlays: Overlays,
  { canAddExpense, verifiedGroupId, activeGroupArchivedAt }: OverlayActionsContext
) {
  const { ensureDirectGroup, generateMemberRecoveryUrl, setActiveNav, pushToast } =
    useAppStore();
  const {
    splittingFriendId,
    setSplittingFriendId,
    setEditingExpense,
    setExpensePrefill,
    setExpenseModalOpen,
    setFriendTargetGroupId,
    setFriendModalOpen,
    setRecoverState,
  } = overlays;

  const handleOpenNewExpense = useCallback(() => {
    if (!canAddExpense) {
      // Never fail silently: say why an expense can't be added here.
      const st = useAppStore.getState();
      const reason = !st.currentUser
        ? "Sign in to add expenses."
        : !verifiedGroupId
          ? "Confirm this device or join a group to add expenses."
          : activeGroupArchivedAt
            ? "This group is archived. Expenses can't be added to it."
            : "You're only viewing this group. Join it to add expenses.";
      st.pushToast(reason, "info");
      return;
    }
    setEditingExpense(null);
    setExpensePrefill(null);
    setExpenseModalOpen(true);
  }, [canAddExpense, verifiedGroupId, activeGroupArchivedAt, setEditingExpense, setExpensePrefill, setExpenseModalOpen]);

  const handleSplitWithFriend = async (friend: Person) => {
    if (splittingFriendId) return;
    setSplittingFriendId(friend.id);
    try {
      const groupId = await ensureDirectGroup(friend.id, friend);
      if (groupId) {
        setActiveNav("group", groupId);
        setEditingExpense(null);
        setExpensePrefill(null);
        setExpenseModalOpen(true);
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not open friend group.",
        "error"
      );
    } finally {
      setSplittingFriendId(null);
    }
  };

  // "Add people" from a 1:1: open (or create) the 1:1 ledger, then add members to it. The server
  // converts it into a normal group on the first add; history and balances are kept.
  const handleAddPeopleWithFriend = async (friend: Person) => {
    if (splittingFriendId) return;
    setSplittingFriendId(friend.id);
    try {
      const groupId = await ensureDirectGroup(friend.id, friend);
      if (groupId) {
        setActiveNav("group", groupId);
        setFriendTargetGroupId(groupId);
        setFriendModalOpen(true);
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not open friend group.",
        "error"
      );
    } finally {
      setSplittingFriendId(null);
    }
  };

  const handleRecoverMember = async (
    groupId: string,
    targetPersonId: string,
    memberName: string
  ) => {
    setRecoverState({ memberName, url: "", loading: true });
    try {
      const url = await generateMemberRecoveryUrl(groupId, targetPersonId);
      setRecoverState({ memberName, url, loading: false });
      const copied = await copyToClipboard(url);
      pushToast(
        copied
          ? `Sign-in link for ${memberName} copied (expires in 5m).`
          : "Sign-in link generated (expires in 5m).",
        copied ? "success" : "info"
      );
    } catch (err) {
      setRecoverState({
        memberName,
        url: "",
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not generate sign-in link.",
      });
    }
  };

  return {
    handleOpenNewExpense,
    handleSplitWithFriend,
    handleAddPeopleWithFriend,
    handleRecoverMember,
  };
}

export type OverlayActions = ReturnType<typeof useOverlayActions>;
