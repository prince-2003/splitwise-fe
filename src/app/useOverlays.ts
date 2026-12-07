import { useCallback, useEffect, useRef, useState } from "react";
import { runCloseGuard } from "@/core/closeGuard";
import { clearDraft, STORAGE_KEYS } from "@/core/storageConstants";
import { useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  Person,
  SyncConflict,
} from "@/core/types";
import type { ExpenseFormPrefill } from "@/hooks/useExpenseForm";
import type { ExternalInvitePromptPayload } from "@/hooks/useSyncLifecycle";

/**
 * Modal & sheet state for the whole app, plus the effects that keep the
 * inspected expense / selected friend in sync with the live ledger.
 */
export function useOverlays(people: Person[], expenses: Expense[]) {
  const { pushToast } = useAppStore();

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expensePrefill, setExpensePrefill] =
    useState<ExpenseFormPrefill | null>(null);
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);
  const [inspectingExpense, setInspectingExpense] = useState<Expense | null>(null);
  const [focusedExpenseId, setFocusedExpenseId] = useState<string | null>(null);
  const [splittingFriendId, setSplittingFriendId] = useState<string | null>(null);
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [friendTargetGroupId, setFriendTargetGroupId] = useState<string | null>(
    null
  );
  const [joinGroupId, setJoinGroupId] = useState<string | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    edge: DebtEdge;
    groupId: string;
  } | null>(null);
  const [shareMembersState, setShareMembersState] = useState<{
    groupId: string;
    initialTab: "share" | "members" | "settings";
  } | null>(null);
  const [recoverState, setRecoverState] = useState<{
    memberName: string;
    url: string;
    loading: boolean;
    error?: string;
  } | null>(null);
  const [inspectingConflict, setInspectingConflict] =
    useState<SyncConflict | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<Person | null>(null);
  const [mobileFriendDetail, setMobileFriendDetail] = useState<Person | null>(
    null
  );
  const [pendingExternalInvite, setPendingExternalInvite] =
    useState<ExternalInvitePromptPayload | null>(null);

  const closeAllOverlays = useCallback((): boolean => {
    // An open form with unsaved input asks before being discarded.
    if (runCloseGuard()) return false;
    clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
    clearDraft(STORAGE_KEYS.DRAFT_SETTLE);
    clearDraft(STORAGE_KEYS.DRAFT_GROUP);
    setExpenseModalOpen(false);
    setEditingExpense(null);
    setExpensePrefill(null);
    setDeleteAccountModalOpen(false);
    setInspectingExpense(null);
    setIdentityModalOpen(false);
    setGroupModalOpen(false);
    setFriendModalOpen(false);
    setFriendTargetGroupId(null);
    setJoinGroupId(null);
    setSettleTarget(null);
    setShareMembersState(null);
    setRecoverState(null);
    setInspectingConflict(null);
    setPendingExternalInvite(null);
    setMobileFriendDetail(null);
    return true;
  }, []);

  const anyOverlayOpen =
    expenseModalOpen ||
    !!editingExpense ||
    !!inspectingExpense ||
    identityModalOpen ||
    groupModalOpen ||
    deleteAccountModalOpen ||
    friendModalOpen ||
    !!joinGroupId ||
    !!settleTarget ||
    !!shareMembersState ||
    !!recoverState ||
    !!inspectingConflict ||
    !!pendingExternalInvite ||
    !!mobileFriendDetail;

  // Keep selectedFriend & mobileFriendDetail synced with updated people list
  useEffect(() => {
    if (selectedFriend) {
      const fresh = people.find((p) => p.id === selectedFriend.id) ?? null;
      if (!fresh) {
        setSelectedFriend(null);
      } else if (
        fresh.name !== selectedFriend.name ||
        fresh.upiId !== selectedFriend.upiId
      ) {
        setSelectedFriend(fresh);
      }
    }
    if (mobileFriendDetail) {
      const freshMobile =
        people.find((p) => p.id === mobileFriendDetail.id) ?? null;
      if (!freshMobile) {
        setMobileFriendDetail(null);
      } else if (
        freshMobile.name !== mobileFriendDetail.name ||
        freshMobile.upiId !== mobileFriendDetail.upiId
      ) {
        setMobileFriendDetail(freshMobile);
      }
    }
  }, [people, selectedFriend, mobileFriendDetail]);

  const liveInspectingExpense = inspectingExpense
    ? expenses.find((e) => e.id === inspectingExpense.id) ?? inspectingExpense
    : null;

  // If the expense being viewed disappears from the live ledger after we've
  // seen it there (deleted on another device, or a temp id replaced on sync),
  // close the sheet instead of showing a stale copy that can still be edited.
  const inspectingSeenLiveRef = useRef<string | null>(null);
  const inspectingIsLive =
    !!inspectingExpense && expenses.some((e) => e.id === inspectingExpense.id);
  useEffect(() => {
    if (!inspectingExpense) {
      inspectingSeenLiveRef.current = null;
      return;
    }
    if (inspectingIsLive) {
      inspectingSeenLiveRef.current = inspectingExpense.id;
      return;
    }
    if (inspectingSeenLiveRef.current !== inspectingExpense.id) return;
    inspectingSeenLiveRef.current = null;
    setInspectingExpense(null);
    if (!inspectingExpense.id.startsWith("offline_")) {
      pushToast("That expense was deleted", "info");
    }
  }, [inspectingExpense, inspectingIsLive, pushToast]);

  return {
    expenseModalOpen,
    setExpenseModalOpen,
    editingExpense,
    setEditingExpense,
    expensePrefill,
    setExpensePrefill,
    deleteAccountModalOpen,
    setDeleteAccountModalOpen,
    inspectingExpense,
    setInspectingExpense,
    liveInspectingExpense,
    focusedExpenseId,
    setFocusedExpenseId,
    splittingFriendId,
    setSplittingFriendId,
    identityModalOpen,
    setIdentityModalOpen,
    groupModalOpen,
    setGroupModalOpen,
    friendModalOpen,
    setFriendModalOpen,
    friendTargetGroupId,
    setFriendTargetGroupId,
    joinGroupId,
    setJoinGroupId,
    settleTarget,
    setSettleTarget,
    shareMembersState,
    setShareMembersState,
    recoverState,
    setRecoverState,
    inspectingConflict,
    setInspectingConflict,
    selectedFriend,
    setSelectedFriend,
    mobileFriendDetail,
    setMobileFriendDetail,
    pendingExternalInvite,
    setPendingExternalInvite,
    closeAllOverlays,
    anyOverlayOpen,
  };
}

export type Overlays = ReturnType<typeof useOverlays>;
