import { computeNextDueDate } from "@/domain/ledger/recurring";
import { useAppStore } from "@/store";
import type { Expense } from "@/domain/types";
import {
  useExpenseForm,
  type ExpenseFormPrefill,
} from "@/features/expenses/useExpenseForm";
import { useSharedSplitrData } from "@/lib/useSplitrData";
import { BottomSheet } from "@/components/BottomSheet";
import { AmountField } from "@/features/expenses/form/AmountField";
import {
  ExpenseDetailsFields,
} from "@/features/expenses/form/ExpenseDetailsFields";
import { PeopleFields } from "@/features/expenses/form/PeopleFields";
import { SplitEditor } from "@/features/expenses/form/SplitEditor";
import { FormFooter } from "@/features/expenses/form/FormFooter";

export interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingExpense?: Expense | null;
  prefill?: ExpenseFormPrefill | null;
}

export function ExpenseFormModal({
  isOpen,
  onClose,
  editingExpense = null,
  prefill = null,
}: ExpenseFormModalProps) {
  const {
    currentUser,
    tokens,
    activeGroupId,
    addExpense,
    updateExpense,
    createGroupTemplate,
    updateGroupTemplate,
  } = useAppStore();
  const { people, groups } = useSharedSplitrData();

  const currentUserId = currentUser?.id ?? "";

  const form = useExpenseForm({
    isOpen,
    editingExpense,
    prefill,
    activeGroupId,
    groups,
    people,
    currentUserId,
    tokens,
    onSave: async (payload) => {
      if (payload.editingExpenseId) {
        await updateExpense(payload.groupId, payload.editingExpenseId, {
          title: payload.title,
          amount: payload.amount,
          paidBy: payload.paidBy,
          category: payload.category,
          expenseDate: payload.expenseDate,
          notes: payload.notes ?? "",
          kind: payload.kind,
          source: payload.source,
          splits: payload.splits,
        });
      } else {
        if (
          (payload.templateIdToAdvance || payload.repeatMonthly) &&
          typeof navigator !== "undefined" &&
          !navigator.onLine
        ) {
          throw new Error(
            "You're offline. Reconnect before posting or scheduling recurring expenses."
          );
        }
        await addExpense({
          groupId: payload.groupId,
          title: payload.title,
          amount: payload.amount,
          paidBy: payload.paidBy,
          category: payload.category,
          expenseDate: payload.expenseDate,
          notes: payload.notes,
          kind: payload.kind,
          source: payload.source,
          splits: payload.splits,
        });
        if (payload.templateIdToAdvance) {
          await updateGroupTemplate(
            payload.groupId,
            payload.templateIdToAdvance,
            "advance"
          );
        }
        if (payload.repeatMonthly && payload.dayOfMonth) {
          const cadence = payload.cadence ?? "monthly";
          await createGroupTemplate(payload.groupId, {
            title: payload.title,
            amount: payload.amount,
            paidBy: payload.paidBy,
            category: payload.category,
            notes: payload.notes,
            splitMethod: payload.splitMethod ?? "exact",
            splits: payload.templateSplits ?? payload.splits,
            cadence,
            dayOfMonth: payload.dayOfMonth,
            nextDueDate: computeNextDueDate(
              payload.expenseDate,
              cadence,
              payload.dayOfMonth
            ),
          });
        }
      }
    },
    onClose,
  });

  const isDirectGroup = Boolean(
    form.selectedGroup &&
      (form.selectedGroup.isDirect ??
        (form.selectedGroup.category === "default" &&
          form.selectedGroup.memberIds.length === 2))
  );
  const canRepeatMonthly =
    !editingExpense &&
    !isDirectGroup &&
    !prefill?.kind &&
    form.kind === "standard";
  const isEditing = Boolean(editingExpense);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={form.handleClose}
      title={
        editingExpense
          ? "Edit expense"
          : prefill?.kind === "kitty_topup"
            ? "Top up Kitty"
            : prefill?.kind === "kitty_refund"
              ? "Refund Kitty"
              : prefill?.source === "kitty"
                ? "Pay from Kitty"
                : "New expense"
      }
      maxWidthClass="md:max-w-[520px]"
    >
      <form
        onSubmit={(e) => void form.handleSubmit(e)}
        className="p-4 sm:p-5 space-y-4"
      >
        <AmountField form={form} />
        <ExpenseDetailsFields
          form={form}
          isOpen={isOpen}
          canRepeatMonthly={canRepeatMonthly}
        />
        <PeopleFields
          form={form}
          groups={groups}
          tokens={tokens}
          currentUserId={currentUserId}
          isEditing={isEditing}
        />
        <SplitEditor form={form} currentUserId={currentUserId} />
        <FormFooter form={form} currentUserId={currentUserId} isEditing={isEditing} />
      </form>
    </BottomSheet>
  );
}
