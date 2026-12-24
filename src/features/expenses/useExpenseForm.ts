import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { haptic } from "@/components/haptics";
import { inferCategory } from "@/domain/categories";
import type {
  ExpenseCategory,
  ExpenseKind,
  ExpenseSource,
  Person,
  TemplateCadence,
} from "@/domain/types";
import { initialValues } from "@/features/expenses/form/initialValues";
import {
  buildSavePayload,
  isFormDirty,
  validateExpenseForm,
} from "@/features/expenses/form/savePayload";
import type {
  ExpenseDraft,
  KittyMode,
  UseExpenseFormOptions,
  UseExpenseFormResult,
} from "@/features/expenses/form/types";
import { useDiscardGuard } from "@/features/expenses/form/useDiscardGuard";
import { useExpenseDraftAutosave } from "@/features/expenses/form/useExpenseDraftAutosave";
import { useSplitAllocation } from "@/features/expenses/form/useSplitAllocation";
import { readDraft, STORAGE_KEYS } from "@/lib/storageConstants";
import { isTokenForUser } from "@/store";

export type * from "@/features/expenses/form/types";

export function getTodayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Manages expense creation and editing state, split method tabs,
 * per-member custom allocations, validation, and form submission.
 */
export function useExpenseForm({
  isOpen,
  editingExpense = null,
  prefill = null,
  activeGroupId,
  groups,
  people,
  currentUserId,
  tokens,
  onSave,
  onClose,
}: UseExpenseFormOptions): UseExpenseFormResult {
  const writableGroups = useMemo(
    () =>
      groups.filter(
        (g) => !g.archivedAt && isTokenForUser(tokens[g.id], currentUserId, true)
      ),
    [groups, tokens, currentUserId]
  );

  const todayYmd = getTodayYmd();

  const [groupId, setGroupId] = useState(
    activeGroupId || writableGroups[0]?.id || groups[0]?.id || ""
  );
  const [title, setTitleState] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [paidBy, setPaidBy] = useState(
    editingExpense ? editingExpense.paidBy : currentUserId
  );
  const [category, setCategoryState] = useState<ExpenseCategory>("other");
  const [expenseDate, setExpenseDate] = useState<string>(todayYmd);
  const [notes, setNotesState] = useState("");
  const [kind, setKind] = useState<ExpenseKind>("standard");
  const [source, setSource] = useState<ExpenseSource>("personal");
  const [repeatMonthly, setRepeatMonthly] = useState(false);
  const [cadence, setCadence] = useState<TemplateCadence>("monthly");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const selectedGroup = groups.find((g) => g.id === groupId) ?? groups[0];
  const groupMembers = useMemo(
    () =>
      (selectedGroup?.memberIds ?? [])
        .map((id) => people.find((p) => p.id === id))
        // Deleted accounts can't be payer or split participant (server rejects it).
        .filter((p): p is Person => Boolean(p) && !p?.deleted),
    [selectedGroup, people]
  );

  const amountNum = parseFloat(amountStr) || 0;
  const split = useSplitAllocation(groupMembers, amountNum);
  const loadSplit = split.load;

  const initSessionRef = useRef<string | null>(null);
  const categoryOverrideRef = useRef(false);
  const [hydratedSession, setHydratedSession] = useState<string | null>(null);

  const sessionKey = isOpen
    ? editingExpense
      ? `edit:${editingExpense.id}`
      : prefill
        ? `prefill:${prefill.key ?? prefill.templateIdToAdvance ?? `${prefill.kind ?? ""}:${prefill.source ?? ""}:${prefill.groupId ?? activeGroupId ?? ""}`}`
        : `new:${activeGroupId ?? ""}`
    : null;

  const isHydrated =
    isOpen && !!currentUserId && !!sessionKey && hydratedSession === sessionKey;

  const draft = useExpenseDraftAutosave(
    isOpen,
    isHydrated
      ? {
          userId: currentUserId,
          mode: editingExpense ? "edit" : "new",
          editingExpenseId: editingExpense?.id ?? null,
          groupId,
          title,
          amountStr,
          paidBy,
          category,
          categoryManuallyChosen: categoryOverrideRef.current,
          expenseDate,
          notes,
          kind,
          source,
          splitMethod: split.splitMethod,
          included: split.included,
          exactValues: split.exactValues,
          exactTyped: split.exactTyped,
          pctTyped: split.pctTyped,
          pctValues: split.pctValues,
          shareValues: split.shareValues,
          updatedAt: Date.now(),
        }
      : null
  );
  const { resume, discard, cancelAndClear } = draft;

  // Fill the form once per session, before it paints.
  useLayoutEffect(() => {
    if (!isOpen || !sessionKey) {
      initSessionRef.current = null;
      discard();
      setHydratedSession(null);
      return;
    }

    if (initSessionRef.current === sessionKey) return;
    if (!editingExpense && groups.length === 0) return;
    initSessionRef.current = sessionKey;
    resume();

    setError("");
    setSubmitting(false);

    const saved =
      currentUserId && !prefill
        ? readDraft<ExpenseDraft>(STORAGE_KEYS.DRAFT_EXPENSE, currentUserId)
        : null;
    const savedMatches =
      !!saved &&
      (editingExpense
        ? saved.mode === "edit" && saved.editingExpenseId === editingExpense.id
        : saved.mode === "new");

    const next = initialValues({
      draft: savedMatches ? saved : null,
      editingExpense,
      prefill,
      activeGroupId,
      groups,
      writableGroups,
      tokens,
      currentUserId,
      todayYmd,
    });
    setGroupId(next.groupId);
    setTitleState(next.title);
    setAmountStr(next.amountStr);
    setPaidBy(next.paidBy);
    categoryOverrideRef.current = next.categoryChosen;
    setCategoryState(next.category);
    setExpenseDate(next.expenseDate);
    setNotesState(next.notes);
    setKind(next.kind);
    setSource(next.source);
    if (next.repeatMonthly !== undefined) setRepeatMonthly(next.repeatMonthly);
    if (next.cadence) setCadence(next.cadence);
    loadSplit(next);
    setHydratedSession(sessionKey);
  }, [
    isOpen,
    sessionKey,
    editingExpense,
    prefill,
    activeGroupId,
    groups,
    tokens,
    writableGroups,
    currentUserId,
    todayYmd,
    resume,
    discard,
    loadSplit,
  ]);

  const setTitle = useCallback((nextTitle: string) => {
    setTitleState(nextTitle);
    if (!categoryOverrideRef.current) {
      setCategoryState(inferCategory(nextTitle));
    }
  }, []);

  const setCategory = useCallback((nextCategory: ExpenseCategory) => {
    categoryOverrideRef.current = true;
    setCategoryState(nextCategory);
  }, []);

  const setNotes = useCallback((nextNotes: string) => {
    setNotesState(nextNotes.slice(0, 500));
  }, []);

  const isDirty =
    isOpen &&
    isFormDirty(
      {
        title,
        amountStr,
        notes,
        paidBy,
        splitMethod: split.splitMethod,
        included: split.included,
        exactValues: split.exactValues,
      },
      editingExpense
    );

  const { confirmDiscard, keepEditing, discardAndClose, handleClose } = useDiscardGuard({
    isOpen,
    isDirty,
    submitting,
    clearDraft: cancelAndClear,
    onClose,
  });

  const handleGroupChange = (newGrpId: string) => {
    setGroupId(newGrpId);
    const mIds = groups.find((g) => g.id === newGrpId)?.memberIds ?? [];
    if (!mIds.includes(paidBy)) {
      setPaidBy(mIds.includes(currentUserId) ? currentUserId : mIds[0] ?? currentUserId);
    }
    split.includeOnly(mIds);
  };

  const handleAmountChange = (nextAmountStr: string) => {
    setAmountStr(nextAmountStr);
    split.refillExact(parseFloat(nextAmountStr) || 0);
  };

  const myShare = useMemo(
    () => split.splitPreview.splits.find((s) => s.personId === currentUserId)?.share ?? 0,
    [split.splitPreview.splits, currentUserId]
  );

  const myNetImpact = useMemo(() => {
    if (!currentUserId || amountNum <= 0) return 0;
    const paid = paidBy === currentUserId ? amountNum : 0;
    return Math.round((paid - myShare) * 100) / 100;
  }, [currentUserId, paidBy, amountNum, myShare]);

  const kittyHolderId = selectedGroup?.kittyEnabled ? selectedGroup.kittyHolder || "" : "";
  const isKittyHolder = Boolean(kittyHolderId) && kittyHolderId === currentUserId;

  const selectKittyMode = (mode: KittyMode) => {
    if (mode === "personal") {
      setKind("standard");
      setSource("personal");
      return;
    }
    if (mode === "kitty_topup") {
      setKind("kitty_topup");
      setSource("personal");
      setPaidBy(currentUserId);
      // A top-up is your own money, credited 100% to the holder.
      if (kittyHolderId) {
        split.assignAllTo(selectedGroup?.memberIds ?? [], kittyHolderId);
      }
      return;
    }
    setKind(mode === "kitty_refund" ? "kitty_refund" : "standard");
    setSource(mode === "kitty_refund" ? "personal" : "kitty");
    if (kittyHolderId) setPaidBy(kittyHolderId);
  };

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    setError("");
    const fail = (message: string) => {
      setError(message);
      haptic("error");
    };
    const values = {
      groupId,
      selectedGroup,
      title,
      amountNum,
      paidBy,
      category,
      expenseDate,
      todayYmd,
      notes,
      kind,
      source,
      repeatMonthly,
      cadence,
      splitMethod: split.splitMethod,
      splitPreview: split.splitPreview,
      activeMemberIds: split.activeMemberIds,
      pctValues: split.pctValues,
      shareValues: split.shareValues,
      currentUserId,
      kittyHolderId,
      editingExpense,
      prefill,
    };
    const problem = validateExpenseForm(values);
    if (problem) {
      fail(problem);
      return;
    }

    setSubmitting(true);
    try {
      await onSave(buildSavePayload(values));
      cancelAndClear();
      haptic("success");
      onClose();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Failed to save expense.");
    } finally {
      setSubmitting(false);
    }
  };

  return {
    groupId,
    selectedGroup,
    writableGroups,
    groupMembers,
    activeMembers: split.activeMembers,
    title,
    setTitle,
    amountStr,
    amountNum,
    handleAmountChange,
    paidBy,
    setPaidBy,
    category,
    setCategory,
    expenseDate,
    setExpenseDate,
    todayYmd,
    notes,
    setNotes,
    kind,
    setKind,
    source,
    setSource,
    kittyHolderId,
    isKittyHolder,
    selectKittyMode,
    repeatMonthly,
    setRepeatMonthly,
    cadence,
    setCadence,
    splitMethod: split.splitMethod,
    handleTabChange: split.handleTabChange,
    included: split.included,
    handleToggleMember: split.handleToggleMember,
    exactValues: split.exactValues,
    pctValues: split.pctValues,
    shareValues: split.shareValues,
    handleExactChange: split.handleExactChange,
    handleExactBlur: split.handleExactBlur,
    exactTyped: split.exactTyped,
    handlePctChange: split.handlePctChange,
    handlePctBlur: split.handlePctBlur,
    pctTyped: split.pctTyped,
    handleShareChange: split.handleShareChange,
    handleGroupChange,
    handleAutoFillEvenly: split.handleAutoFillEvenly,
    splitPreview: split.splitPreview,
    myShare,
    myNetImpact,
    error,
    setError,
    submitting,
    handleSubmit,
    handleClose,
    confirmDiscard,
    keepEditing,
    discardAndClose,
  };
}
