import { Suspense } from "react";
import { useAppStore } from "@/store";
import type { Expense, Group, Settlement } from "@/domain/types";
import { OldDeviceSheet } from "@/features/devices/OldDeviceSheet";
import { SignInDevicePicker } from "@/features/devices/RemoveDeviceSheet";
import {
  AddFriendModal,
  ClaimInviteSheet,
  ConflictDetailModal,
  CreateGroupModal,
  DeleteAccountModal,
  EmailVerificationSheet,
  ExpenseDetailModal,
  ExpenseFormModal,
  ExternalInviteGuardModal,
  FriendDetailModal,
  GroupShareMembersModal,
  IdentityModal,
  JoinGroupModal,
  RecoverMemberModal,
  SettleModal,
} from "@/app/lazyViews";
import type { OverlayActions } from "@/app/useOverlayActions";
import type { Overlays } from "@/app/useOverlays";

interface AppModalsProps {
  overlays: Overlays;
  actions: OverlayActions;
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  setWelcomeRecoveryMode: (value: boolean) => void;
}

/** Every lazily loaded modal/sheet, driven by the shared overlay state. */
export function AppModals({
  overlays,
  actions,
  groups,
  expenses,
  settlements,
  setWelcomeRecoveryMode,
}: AppModalsProps) {
  const { setActiveNav } = useAppStore();
  const { handleSplitWithFriend, handleAddPeopleWithFriend, handleRecoverMember } =
    actions;
  const {
    liveInspectingExpense,
    setInspectingExpense,
    setEditingExpense,
    setExpenseModalOpen,
    setFocusedExpenseId,
    expenseModalOpen,
    editingExpense,
    expensePrefill,
    setExpensePrefill,
    deleteAccountModalOpen,
    setDeleteAccountModalOpen,
    identityModalOpen,
    setIdentityModalOpen,
    joinGroupId,
    setJoinGroupId,
    pendingExternalInvite,
    setPendingExternalInvite,
    groupModalOpen,
    setGroupModalOpen,
    friendModalOpen,
    setFriendModalOpen,
    friendTargetGroupId,
    setFriendTargetGroupId,
    settleTarget,
    setSettleTarget,
    shareMembersState,
    setShareMembersState,
    recoverState,
    setRecoverState,
    inspectingConflict,
    setInspectingConflict,
    mobileFriendDetail,
    setMobileFriendDetail,
    splittingFriendId,
  } = overlays;
  const joinGroupObj = joinGroupId
    ? groups.find((g) => g.id === joinGroupId)
    : undefined;

  return (
    <Suspense fallback={null}>
      <ExpenseDetailModal
        expense={liveInspectingExpense}
        onClose={() => setInspectingExpense(null)}
        onEdit={(exp) => {
          setInspectingExpense(null);
          setEditingExpense(exp);
          setExpenseModalOpen(true);
        }}
        onOpenInGroup={(exp) => {
          setInspectingExpense(null);
          setFocusedExpenseId(exp.id);
          setActiveNav("group", exp.groupId);
        }}
      />

      <ExpenseFormModal
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
          setExpensePrefill(null);
        }}
        editingExpense={editingExpense}
        prefill={expensePrefill}
      />

      <EmailVerificationSheet />

      <ClaimInviteSheet />

      <DeleteAccountModal
        isOpen={deleteAccountModalOpen}
        onClose={() => setDeleteAccountModalOpen(false)}
      />

      <IdentityModal
        isOpen={identityModalOpen}
        onClose={() => setIdentityModalOpen(false)}
        onUseRecoveryLink={() => {
          setIdentityModalOpen(false);
          setActiveNav("dashboard", null);
          setWelcomeRecoveryMode(true);
        }}
      />

      <JoinGroupModal
        groupId={joinGroupId}
        groupName={joinGroupObj?.name}
        onClose={() => setJoinGroupId(null)}
      />

      <ExternalInviteGuardModal
        pendingInvite={pendingExternalInvite}
        onClose={() => setPendingExternalInvite(null)}
      />

      <CreateGroupModal
        isOpen={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
      />

      <AddFriendModal
        isOpen={friendModalOpen}
        targetGroupId={friendTargetGroupId}
        onClose={() => {
          setFriendModalOpen(false);
          setFriendTargetGroupId(null);
        }}
      />

      <SettleModal
        target={settleTarget}
        onClose={() => setSettleTarget(null)}
      />

      <GroupShareMembersModal
        groupId={shareMembersState?.groupId ?? null}
        initialTab={shareMembersState?.initialTab ?? "share"}
        onClose={() => setShareMembersState(null)}
        onAddMember={(gid) => {
          setShareMembersState(null);
          setFriendTargetGroupId(gid);
          setFriendModalOpen(true);
        }}
        onRecoverMember={(personId, name) => {
          if (!shareMembersState?.groupId) return;
          const gid = shareMembersState.groupId;
          // Hand off to the Recover sheet instead of stacking two sheets.
          setShareMembersState(null);
          void handleRecoverMember(gid, personId, name);
        }}
      />

      <RecoverMemberModal
        isOpen={!!recoverState}
        onClose={() => setRecoverState(null)}
        memberName={recoverState?.memberName}
        url={recoverState?.url ?? ""}
        loading={recoverState?.loading}
        error={recoverState?.error}
      />

      <ConflictDetailModal
        conflict={inspectingConflict}
        onClose={() => setInspectingConflict(null)}
      />

      <FriendDetailModal
        friend={mobileFriendDetail}
        groups={groups}
        expenses={expenses}
        settlements={settlements}
        splittingFriendId={splittingFriendId}
        onClose={() => setMobileFriendDetail(null)}
        onSettleEdge={(edge, gid) => setSettleTarget({ edge, groupId: gid })}
        onOpenGroup={(gid) => setActiveNav("group", gid)}
        onInspectExpense={(exp) => setInspectingExpense(exp)}
        onSplitWithFriend={(friend) => {
          void handleSplitWithFriend(friend);
        }}
        onAddPeople={(friend) => {
          void handleAddPeopleWithFriend(friend);
        }}
      />

      <OldDeviceSheet />

      <SignInDevicePicker />
    </Suspense>
  );
}
