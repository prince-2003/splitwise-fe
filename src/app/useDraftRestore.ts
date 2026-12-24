import { useEffect, useRef } from "react";
import { clearDraft, readDraft, STORAGE_KEYS } from "@/lib/storageConstants";
import { useAppStore } from "@/store";
import type { Expense, Group } from "@/domain/types";
import type { ExpenseDraft } from "@/features/expenses/useExpenseForm";
import type { GroupDraft } from "@/features/groups/CreateGroupModal";
import type { SettleDraft } from "@/features/settlements/SettleModal";
import type { Overlays } from "@/app/useOverlays";

/** Re-opens the form that had an unsaved draft when the app was reloaded. */
export function useDraftRestore(
  overlays: Pick<
    Overlays,
    | "setEditingExpense"
    | "setExpenseModalOpen"
    | "setSettleTarget"
    | "setGroupModalOpen"
  >,
  groups: Group[],
  expenses: Expense[],
  isLoading: boolean
) {
  const { currentUser, pushToast } = useAppStore();
  const {
    setEditingExpense,
    setExpenseModalOpen,
    setSettleTarget,
    setGroupModalOpen,
  } = overlays;

  const draftRestoredRef = useRef(false);

  useEffect(() => {
    if (draftRestoredRef.current || !currentUser) return;

    const expenseDraft = readDraft<ExpenseDraft>(
      STORAGE_KEYS.DRAFT_EXPENSE,
      currentUser.id
    );
    if (expenseDraft) {
      if (expenseDraft.mode === "edit" && expenseDraft.editingExpenseId) {
        const targetExpense = expenses.find(
          (e) => e.id === expenseDraft.editingExpenseId
        );
        if (targetExpense) {
          draftRestoredRef.current = true;
          setEditingExpense(targetExpense);
          setExpenseModalOpen(true);
          pushToast("App updated. Unsaved draft restored", "info");
          return;
        }
        if (isLoading) return;
        clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
      } else if (expenseDraft.mode === "new") {
        if (groups.length === 0 && isLoading) return;
        if (groups.length > 0) {
          draftRestoredRef.current = true;
          setEditingExpense(null);
          setExpenseModalOpen(true);
          pushToast("App updated. Unsaved draft restored", "info");
          return;
        }
        clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
      }
    }

    const settleDraft = readDraft<SettleDraft>(
      STORAGE_KEYS.DRAFT_SETTLE,
      currentUser.id
    );
    if (settleDraft) {
      if (groups.length === 0 && isLoading) return;
      draftRestoredRef.current = true;
      setSettleTarget({
        edge: {
          from: settleDraft.fromId,
          to: settleDraft.toId,
          amount: settleDraft.maxAmount,
        },
        groupId: settleDraft.groupId,
      });
      pushToast("App updated. Unsaved draft restored", "info");
      return;
    }

    const groupDraft = readDraft<GroupDraft>(
      STORAGE_KEYS.DRAFT_GROUP,
      currentUser.id
    );
    if (groupDraft) {
      draftRestoredRef.current = true;
      setGroupModalOpen(true);
      pushToast("App updated. Unsaved draft restored", "info");
      return;
    }

    if (!isLoading) {
      draftRestoredRef.current = true;
    }
  }, [
    currentUser,
    groups,
    expenses,
    isLoading,
    pushToast,
    setEditingExpense,
    setExpenseModalOpen,
    setSettleTarget,
    setGroupModalOpen,
  ]);
}
