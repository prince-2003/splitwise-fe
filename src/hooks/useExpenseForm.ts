import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { inferCategory } from "@/domain/categories";
import { setCloseGuard } from "@/lib/closeGuard";
import {
  fillExactMap,
  buildEvenPctMap,
  computeSplitPreview,
  kittyExpenseError,
  type SplitPreviewResult,
} from "@/domain/ledger";
import {
  clearDraft,
  readDraft,
  STORAGE_KEYS,
  writeDraft,
} from "@/lib/storageConstants";
import { isTokenForUser } from "@/store";
import { SW_APPLYING_EVENT } from "@/lib/swUpdate";
import { haptic } from "@/components/haptics";
import type {
  Expense,
  ExpenseCategory,
  ExpenseKind,
  ExpenseSource,
  Group,
  GroupTokens,
  Person,
  SplitMethod,
  TemplateCadence,
} from "@/domain/types";

export function getTodayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Trip-kitty mode pills in the expense form. */
export type KittyMode = "personal" | "kitty_spend" | "kitty_topup" | "kitty_refund";

export interface ExpenseDraft {
  userId: string;
  mode: "new" | "edit";
  editingExpenseId: string | null;
  groupId: string;
  title: string;
  amountStr: string;
  paidBy: string;
  category?: ExpenseCategory;
  categoryManuallyChosen?: boolean;
  expenseDate?: string;
  notes?: string;
  kind?: ExpenseKind;
  source?: ExpenseSource;
  splitMethod: SplitMethod;
  included: Record<string, boolean>;
  exactValues: Record<string, string>;
  /** Members whose exact amount was typed; the others share what is left. */
  exactTyped?: string[];
  pctTyped?: string[];
  pctValues: Record<string, string>;
  shareValues: Record<string, string>;
  updatedAt: number;
}

export interface ExpenseFormPrefill {
  key?: string;
  groupId?: string;
  title?: string;
  amount?: number;
  paidBy?: string;
  category?: ExpenseCategory;
  notes?: string;
  splitMethod?: SplitMethod;
  splits?: { personId: string; share: number }[];
  split100ToPersonId?: string;
  kind?: ExpenseKind;
  source?: ExpenseSource;
  templateIdToAdvance?: string;
}

export interface ExpenseFormSavePayload {
  groupId: string;
  title: string;
  amount: number;
  paidBy: string;
  category: ExpenseCategory;
  expenseDate: string;
  notes?: string;
  kind?: ExpenseKind;
  source?: ExpenseSource;
  repeatMonthly?: boolean;
  cadence?: TemplateCadence;
  dayOfMonth?: number;
  splitMethod?: SplitMethod;
  templateSplits?: { personId: string; share: number }[];
  templateIdToAdvance?: string;
  splits: { personId: string; share: number }[];
  editingExpenseId?: string;
}

export interface UseExpenseFormOptions {
  isOpen: boolean;
  editingExpense?: Expense | null;
  prefill?: ExpenseFormPrefill | null;
  activeGroupId: string | null;
  groups: Group[];
  people: Person[];
  currentUserId: string;
  tokens: Record<string, GroupTokens>;
  onSave: (payload: ExpenseFormSavePayload) => Promise<void>;
  onClose: () => void;
}

export interface UseExpenseFormResult {
  groupId: string;
  selectedGroup: Group | undefined;
  writableGroups: Group[];
  groupMembers: Person[];
  activeMembers: Person[];
  title: string;
  setTitle: (title: string) => void;
  amountStr: string;
  amountNum: number;
  handleAmountChange: (nextAmountStr: string) => void;
  paidBy: string;
  setPaidBy: (personId: string) => void;
  category: ExpenseCategory;
  setCategory: (category: ExpenseCategory) => void;
  expenseDate: string;
  setExpenseDate: (date: string) => void;
  todayYmd: string;
  notes: string;
  setNotes: (notes: string) => void;
  kind: ExpenseKind;
  setKind: (kind: ExpenseKind) => void;
  source: ExpenseSource;
  setSource: (source: ExpenseSource) => void;
  /** Explicit trip-kitty holder of the selected group ("" when none / kitty off). */
  kittyHolderId: string;
  isKittyHolder: boolean;
  /** Switches kitty mode and aligns payer/splits with the server's kitty rules. */
  selectKittyMode: (mode: KittyMode) => void;
  repeatMonthly: boolean;
  setRepeatMonthly: (repeat: boolean) => void;
  cadence: TemplateCadence;
  setCadence: (cadence: TemplateCadence) => void;
  splitMethod: SplitMethod;
  handleTabChange: (tabId: SplitMethod) => void;
  included: Record<string, boolean>;
  handleToggleMember: (memberId: string) => void;
  exactValues: Record<string, string>;
  pctValues: Record<string, string>;
  shareValues: Record<string, string>;
  handleExactChange: (memberId: string, value: string) => void;
  handleExactBlur: () => void;
  exactTyped: string[];
  handlePctChange: (memberId: string, value: string) => void;
  handlePctBlur: () => void;
  pctTyped: string[];
  handleShareChange: (memberId: string, value: string) => void;
  handleGroupChange: (newGroupId: string) => void;
  handleAutoFillEvenly: () => void;
  splitPreview: SplitPreviewResult;
  myShare: number;
  myNetImpact: number;
  error: string;
  setError: (error: string) => void;
  submitting: boolean;
  confirmDiscard: boolean;
  keepEditing: () => void;
  discardAndClose: () => void;
  handleSubmit: (e?: FormEvent) => Promise<void>;
  handleClose: () => void;
}

function buildEvenShareMap(memberIds: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const id of memberIds) {
    map[id] = "1";
  }
  return map;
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
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  const [submitting, setSubmitting] = useState(false);

  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [exactValues, setExactValues] = useState<Record<string, string>>({});
  const [exactTyped, setExactTyped] = useState<string[]>([]);
  const [pctValues, setPctValues] = useState<Record<string, string>>({});
  const [pctTyped, setPctTyped] = useState<string[]>([]);
  const [shareValues, setShareValues] = useState<Record<string, string>>({});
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

  const initSessionRef = useRef<string | null>(null);
  const categoryOverrideRef = useRef(false);
  const pctCustomizedRef = useRef(false);
  const shareCustomizedRef = useRef(false);
  const closingOrSavedRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef<ExpenseDraft | null>(null);
  const [hydratedSession, setHydratedSession] = useState<string | null>(null);

  const sessionKey = isOpen
    ? editingExpense
      ? `edit:${editingExpense.id}`
      : prefill
        ? `prefill:${prefill.key ?? prefill.templateIdToAdvance ?? `${prefill.kind ?? ""}:${prefill.source ?? ""}:${prefill.groupId ?? activeGroupId ?? ""}`}`
        : `new:${activeGroupId ?? ""}`
    : null;

  useLayoutEffect(() => {
    if (!isOpen || !sessionKey) {
      initSessionRef.current = null;
      latestDraftRef.current = null;
      setHydratedSession(null);
      return;
    }

    if (initSessionRef.current === sessionKey) return;
    if (!editingExpense && groups.length === 0) return;
    initSessionRef.current = sessionKey;
    closingOrSavedRef.current = false;

    setError("");
    setSubmitting(false);

    const draft =
      currentUserId && !prefill
        ? readDraft<ExpenseDraft>(STORAGE_KEYS.DRAFT_EXPENSE, currentUserId)
        : null;
    const draftMatches =
      !!draft &&
      !prefill &&
      (editingExpense
        ? draft.mode === "edit" && draft.editingExpenseId === editingExpense.id
        : draft.mode === "new");

    if (draftMatches && draft) {
      const fallbackGroupId = editingExpense
        ? editingExpense.groupId
        : (activeGroupId &&
            isTokenForUser(tokens[activeGroupId], currentUserId, true) &&
            !groups.find((g) => g.id === activeGroupId)?.archivedAt
            ? activeGroupId
            : "") ||
          writableGroups[0]?.id ||
          groups[0]?.id ||
          "";
      const resolvedGroupId = groups.some((g) => g.id === draft.groupId)
        ? draft.groupId
        : fallbackGroupId;

      setGroupId(resolvedGroupId);
      setTitleState(draft.title);
      setAmountStr(draft.amountStr);
      setPaidBy(
        draft.paidBy || (editingExpense ? editingExpense.paidBy : currentUserId)
      );
      categoryOverrideRef.current = Boolean(
        draft.categoryManuallyChosen ?? (draft.mode === "edit")
      );
      setCategoryState(draft.category ?? inferCategory(draft.title));
      setExpenseDate(draft.expenseDate || todayYmd);
      setNotesState((draft.notes ?? "").slice(0, 500));
      setKind(draft.kind ?? "standard");
      setSource(draft.source ?? "personal");
      setSplitMethod(draft.splitMethod);
      setIncluded(draft.included ?? {});
      setExactValues(draft.exactValues ?? {});
      setPctValues(draft.pctValues ?? {});
      setShareValues(draft.shareValues ?? {});

      // Drafts saved before `exactTyped` existed: keep every amount they hold.
      setExactTyped(
        draft.exactTyped ??
          (draft.mode === "edit" || draft.splitMethod === "exact"
            ? Object.keys(draft.exactValues ?? {}).filter((id) => draft.exactValues[id] !== "")
            : [])
      );
      pctCustomizedRef.current =
        draft.splitMethod === "percentage" &&
        Object.values(draft.pctValues ?? {}).some((v) => v !== "");
      setPctTyped(
        draft.pctTyped ??
          (pctCustomizedRef.current
            ? Object.keys(draft.pctValues ?? {}).filter((id) => draft.pctValues[id] !== "")
            : [])
      );
      shareCustomizedRef.current =
        draft.splitMethod === "shares" &&
        Object.values(draft.shareValues ?? {}).some((v) => v !== "");
      setHydratedSession(sessionKey);
      return;
    }

    if (editingExpense) {
      setGroupId(editingExpense.groupId);
      setTitleState(editingExpense.title);
      setAmountStr(String(editingExpense.amount));
      setPaidBy(editingExpense.paidBy);
      categoryOverrideRef.current = true;
      setCategoryState(editingExpense.category ?? inferCategory(editingExpense.title));
      setExpenseDate(
        (editingExpense.date || editingExpense.createdAt || todayYmd).slice(0, 10)
      );
      setNotesState((editingExpense.notes ?? "").slice(0, 500));
      setKind(editingExpense.kind ?? "standard");
      setSource(editingExpense.source ?? "personal");
      setRepeatMonthly(false);
      setSplitMethod("exact");
      pctCustomizedRef.current = false;
      shareCustomizedRef.current = false;

      const grp = groups.find((g) => g.id === editingExpense.groupId);
      const inc: Record<string, boolean> = {};
      const ex: Record<string, string> = {};
      const sh: Record<string, string> = {};
      const activeIds: string[] = [];
      for (const mId of grp?.memberIds ?? []) {
        const sp = editingExpense.splits.find((s) => s.personId === mId);
        inc[mId] = !!sp;
        if (sp) activeIds.push(mId);
        ex[mId] = sp ? String(sp.share) : "";
        sh[mId] = "1";
      }
      setIncluded(inc);
      setExactValues(ex);
      setExactTyped(activeIds);
      setPctValues(buildEvenPctMap(activeIds));
      setPctTyped([]);
      setShareValues(sh);
    } else if (prefill) {
      const targetGrpId =
        (prefill.groupId &&
          isTokenForUser(tokens[prefill.groupId], currentUserId, true) &&
          !groups.find((g) => g.id === prefill.groupId)?.archivedAt
          ? prefill.groupId
          : "") ||
        (activeGroupId &&
          isTokenForUser(tokens[activeGroupId], currentUserId, true) &&
          !groups.find((g) => g.id === activeGroupId)?.archivedAt
          ? activeGroupId
          : "") ||
        writableGroups[0]?.id ||
        groups[0]?.id ||
        "";
      setGroupId(targetGrpId);
      setTitleState(prefill.title ?? "");
      setAmountStr(
        prefill.amount !== undefined && prefill.amount > 0
          ? String(prefill.amount)
          : ""
      );
      setPaidBy(prefill.paidBy || currentUserId);
      categoryOverrideRef.current = Boolean(prefill.category);
      setCategoryState(
        prefill.category ?? (prefill.title ? inferCategory(prefill.title) : "other")
      );
      setExpenseDate(todayYmd);
      setNotesState((prefill.notes ?? "").slice(0, 500));
      setKind(prefill.kind ?? "standard");
      setSource(prefill.source ?? "personal");
      setRepeatMonthly(false);
      setCadence("monthly");

      const grp = groups.find((g) => g.id === targetGrpId);
      const mIds = grp?.memberIds ?? [];

      if (prefill.split100ToPersonId) {
        const targetId = prefill.split100ToPersonId;
        const inc: Record<string, boolean> = {};
        const pct: Record<string, string> = {};
        for (const mId of mIds) {
          inc[mId] = mId === targetId;
          pct[mId] = mId === targetId ? "100" : "0";
        }
        setExactTyped([]);
        pctCustomizedRef.current = true;
        shareCustomizedRef.current = false;
        setSplitMethod("percentage");
        setIncluded(inc);
        setExactValues({});
        setPctValues(pct);
        setPctTyped(Object.keys(pct));
        setShareValues(buildEvenShareMap(mIds));
      } else if (prefill.splits && prefill.splits.length > 0) {
        const inc: Record<string, boolean> = {};
        const ex: Record<string, string> = {};
        const pct: Record<string, string> = {};
        const sh: Record<string, string> = {};
        const activeIds: string[] = [];
        for (const mId of mIds) {
          const sp = prefill.splits.find((s) => s.personId === mId);
          inc[mId] = !!sp;
          if (sp) activeIds.push(mId);
          ex[mId] = sp ? String(sp.share) : "";
          pct[mId] = sp ? String(sp.share) : "0";
          sh[mId] = sp ? String(sp.share) : "1";
        }
        const prefillMethod = prefill.splitMethod ?? "exact";
        if (prefillMethod === "percentage") {
          setExactTyped([]);
          pctCustomizedRef.current = true;
          shareCustomizedRef.current = false;
          setSplitMethod("percentage");
          setExactValues({});
          setPctValues(pct);
          setPctTyped(Object.keys(pct));
          setShareValues(buildEvenShareMap(mIds));
        } else if (prefillMethod === "shares") {
          setExactTyped([]);
          pctCustomizedRef.current = false;
          shareCustomizedRef.current = true;
          setSplitMethod("shares");
          setExactValues({});
          setPctValues(buildEvenPctMap(activeIds));
          setPctTyped([]);
          setShareValues(sh);
        } else if (prefillMethod === "equal") {
          setExactTyped([]);
          pctCustomizedRef.current = false;
          shareCustomizedRef.current = false;
          setSplitMethod("equal");
          setExactValues({});
          setPctValues(buildEvenPctMap(activeIds));
          setPctTyped([]);
          setShareValues(buildEvenShareMap(mIds));
        } else {
          setExactTyped(activeIds);
          pctCustomizedRef.current = false;
          shareCustomizedRef.current = false;
          setSplitMethod("exact");
          setExactValues(ex);
          setPctValues(buildEvenPctMap(activeIds));
          setPctTyped([]);
          setShareValues(buildEvenShareMap(mIds));
        }
        setIncluded(inc);
      } else {
        const inc: Record<string, boolean> = {};
        for (const mId of mIds) {
          inc[mId] = true;
        }
        setExactTyped([]);
        pctCustomizedRef.current = false;
        shareCustomizedRef.current = false;
        setSplitMethod("equal");
        setIncluded(inc);
        setExactValues({});
        setPctValues(buildEvenPctMap(mIds));
        setPctTyped([]);
        setShareValues(buildEvenShareMap(mIds));
      }
    } else {
      const targetGrpId =
        (activeGroupId &&
          isTokenForUser(tokens[activeGroupId], currentUserId, true) &&
          !groups.find((g) => g.id === activeGroupId)?.archivedAt
          ? activeGroupId
          : "") ||
        writableGroups[0]?.id ||
        groups[0]?.id ||
        "";
      setGroupId(targetGrpId);
      setTitleState("");
      setAmountStr("");
      setPaidBy(currentUserId);
      categoryOverrideRef.current = false;
      setCategoryState("other");
      setExpenseDate(todayYmd);
      setNotesState("");
      setKind("standard");
      setSource("personal");
      setRepeatMonthly(false);
      setSplitMethod("equal");
      setExactTyped([]);
      pctCustomizedRef.current = false;
      shareCustomizedRef.current = false;

      const grp = groups.find((g) => g.id === targetGrpId);
      const inc: Record<string, boolean> = {};
      const mIds = grp?.memberIds ?? [];
      for (const mId of mIds) {
        inc[mId] = true;
      }
      setIncluded(inc);
      setExactValues({});
      setPctValues(buildEvenPctMap(mIds));
      setPctTyped([]);
      setShareValues(buildEvenShareMap(mIds));
    }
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

  const isHydrated =
    isOpen && !!currentUserId && !!sessionKey && hydratedSession === sessionKey;

  latestDraftRef.current =
    isHydrated && !closingOrSavedRef.current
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
          splitMethod,
          included,
          exactValues,
          exactTyped,
          pctTyped,
          pctValues,
          shareValues,
          updatedAt: Date.now(),
        }
      : null;

  useEffect(() => {
    if (!isHydrated || closingOrSavedRef.current || !latestDraftRef.current) {
      return;
    }
    const snapshot: ExpenseDraft = {
      ...latestDraftRef.current,
      updatedAt: Date.now(),
    };
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      if (!closingOrSavedRef.current) {
        writeDraft(STORAGE_KEYS.DRAFT_EXPENSE, snapshot);
      }
    }, 150);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    isHydrated,
    currentUserId,
    editingExpense,
    groupId,
    title,
    amountStr,
    paidBy,
    category,
    expenseDate,
    notes,
    kind,
    source,
    splitMethod,
    included,
    exactValues,
    pctValues,
    shareValues,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const flushDraft = () => {
      if (closingOrSavedRef.current || !latestDraftRef.current) return;
      writeDraft(STORAGE_KEYS.DRAFT_EXPENSE, {
        ...latestDraftRef.current,
        updatedAt: Date.now(),
      });
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener(SW_APPLYING_EVENT, flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener(SW_APPLYING_EVENT, flushDraft);
    };
  }, [isOpen]);

  const cancelAndClearDraft = useCallback(() => {
    closingOrSavedRef.current = true;
    latestDraftRef.current = null;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
  }, []);

  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Has the user entered anything that closing would throw away?
  const isDirty = (() => {
    if (!isOpen) return false;
    if (editingExpense) {
      const e = editingExpense;
      if (title.trim() !== e.title.trim()) return true;
      if (Math.abs((parseFloat(amountStr) || 0) - e.amount) > 0.001) return true;
      if (notes.trim() !== (e.notes ?? "").trim()) return true;
      if (paidBy !== e.paidBy) return true;
      if (splitMethod !== "exact") return true;
      if (
        e.splits.some(
          (sp) =>
            !included[sp.personId] ||
            Math.abs((parseFloat(exactValues[sp.personId] ?? "") || 0) - sp.share) >
              0.001
        )
      ) {
        return true;
      }
      return false;
    }
    return (
      title.trim() !== "" || amountStr.trim() !== "" || notes.trim() !== ""
    );
  })();

  const discardAndClose = useCallback(() => {
    setConfirmDiscard(false);
    cancelAndClearDraft();
    onClose();
  }, [cancelAndClearDraft, onClose]);

  const handleClose = useCallback(() => {
    // Never close mid-save: a later error would land on a hidden form.
    if (submitting) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    discardAndClose();
  }, [submitting, isDirty, discardAndClose]);

  const keepEditing = useCallback(() => setConfirmDiscard(false), []);

  // Let Back / global close requests ask before discarding input.
  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const submittingRef = useRef(submitting);
  submittingRef.current = submitting;
  useEffect(() => {
    if (!isOpen) {
      setConfirmDiscard(false);
      return;
    }
    return setCloseGuard(() => {
      if (!isDirtyRef.current && !submittingRef.current) return false;
      handleCloseRef.current();
      return true;
    });
  }, [isOpen]);

  const amountNum = parseFloat(amountStr) || 0;
  const activeMembers = useMemo(
    () => groupMembers.filter((m) => included[m.id]),
    [groupMembers, included]
  );
  const activeMemberIds = useMemo(
    () => activeMembers.map((m) => m.id),
    [activeMembers]
  );

  const handleGroupChange = (newGrpId: string) => {
    setGroupId(newGrpId);
    const grp = groups.find((g) => g.id === newGrpId);
    const mIds = grp?.memberIds ?? [];
    if (!mIds.includes(paidBy)) {
      setPaidBy(mIds.includes(currentUserId) ? currentUserId : mIds[0] ?? currentUserId);
    }
    const inc: Record<string, boolean> = {};
    for (const mId of mIds) {
      inc[mId] = true;
    }
    setExactTyped([]);
    pctCustomizedRef.current = false;
    shareCustomizedRef.current = false;
    setIncluded(inc);
    setExactValues(fillExactMap(mIds, amountNum, {}, []));
    setPctValues(buildEvenPctMap(mIds));
    setPctTyped([]);
    setShareValues(buildEvenShareMap(mIds));
  };

  const handleAmountChange = (nextAmountStr: string) => {
    setAmountStr(nextAmountStr);
    const nextNum = parseFloat(nextAmountStr) || 0;
    setExactValues((prev) => fillExactMap(activeMemberIds, nextNum, prev, exactTyped));
  };

  const handleToggleMember = (memberId: string) => {
    const nextIncluded = { ...included, [memberId]: !included[memberId] };
    const nextActiveIds = groupMembers
      .filter((m) => nextIncluded[m.id])
      .map((m) => m.id);

    setIncluded(nextIncluded);
    setExactTyped([]);
    pctCustomizedRef.current = false;
    shareCustomizedRef.current = false;
    setPctValues(buildEvenPctMap(nextActiveIds));
    setPctTyped([]);
    setExactValues(fillExactMap(nextActiveIds, amountNum, {}, []));
    setShareValues(buildEvenShareMap(nextActiveIds));
  };

  const handleTabChange = (tabId: SplitMethod) => {
    setSplitMethod(tabId);
    if (tabId === "exact") {
      setExactValues((prev) => fillExactMap(activeMemberIds, amountNum, prev, exactTyped));
    } else if (tabId === "percentage" && !pctCustomizedRef.current) {
      setPctValues(buildEvenPctMap(activeMemberIds));
      setPctTyped([]);
    } else if (tabId === "shares" && !shareCustomizedRef.current) {
      setShareValues(buildEvenShareMap(activeMemberIds));
    }
  };

  const handleAutoFillEvenly = () => {
    if (splitMethod === "exact") {
      setExactTyped([]);
      setExactValues(fillExactMap(activeMemberIds, amountNum, {}, []));
    } else if (splitMethod === "percentage") {
      pctCustomizedRef.current = false;
      setPctValues(buildEvenPctMap(activeMemberIds));
      setPctTyped([]);
    } else if (splitMethod === "shares") {
      shareCustomizedRef.current = false;
      setShareValues(buildEvenShareMap(activeMemberIds));
    }
  };

  const handleExactChange = (memberId: string, value: string) => {
    const others = exactTyped.filter((id) => id !== memberId);
    const typed = value === "" ? others : [...others, memberId];
    // An emptied field stays empty while it has focus, so it can be retyped.
    const fillIds =
      value === "" ? activeMemberIds.filter((id) => id !== memberId) : activeMemberIds;
    setExactTyped(typed);
    setExactValues((prev) => ({
      ...prev,
      [memberId]: value,
      ...fillExactMap(fillIds, amountNum, { ...prev, [memberId]: value }, typed),
    }));
  };

  const handleExactBlur = () => {
    setExactValues((prev) => fillExactMap(activeMemberIds, amountNum, prev, exactTyped));
  };

  // Percentages fill in like exact amounts, out of 100.
  const handlePctChange = (memberId: string, value: string) => {
    pctCustomizedRef.current = true;
    const others = pctTyped.filter((id) => id !== memberId);
    const typed = value === "" ? others : [...others, memberId];
    const fillIds =
      value === "" ? activeMemberIds.filter((id) => id !== memberId) : activeMemberIds;
    setPctTyped(typed);
    setPctValues((prev) => ({
      ...prev,
      [memberId]: value,
      ...fillExactMap(fillIds, 100, { ...prev, [memberId]: value }, typed),
    }));
  };

  const handlePctBlur = () => {
    setPctValues((prev) => fillExactMap(activeMemberIds, 100, prev, pctTyped));
  };

  const handleShareChange = (memberId: string, value: string) => {
    shareCustomizedRef.current = true;
    setShareValues((prev) => ({ ...prev, [memberId]: value }));
  };

  const splitPreview = useMemo(
    () =>
      computeSplitPreview({
        splitMethod,
        activeMemberIds,
        amount: amountNum,
        exactValues,
        pctValues,
        shareValues,
      }),
    [splitMethod, activeMemberIds, amountNum, exactValues, pctValues, shareValues]
  );

  const myShare = useMemo(
    () => splitPreview.splits.find((s) => s.personId === currentUserId)?.share ?? 0,
    [splitPreview.splits, currentUserId]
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
      if (kittyHolderId) {
        // A top-up is your own money, credited 100% to the holder.
        const mIds = selectedGroup?.memberIds ?? [];
        const inc: Record<string, boolean> = {};
        const pct: Record<string, string> = {};
        for (const mId of mIds) {
          inc[mId] = mId === kittyHolderId;
          pct[mId] = mId === kittyHolderId ? "100" : "0";
        }
        setExactTyped([]);
        pctCustomizedRef.current = true;
        shareCustomizedRef.current = false;
        setSplitMethod("percentage");
        setIncluded(inc);
        setExactValues({});
        setPctValues(pct);
        setPctTyped(Object.keys(pct));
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
    if (!groupId) {
      fail("Please select a group.");
      return;
    }
    if (!title.trim()) {
      fail("Please enter a description.");
      return;
    }
    if (amountNum <= 0) {
      fail("Amount must be greater than ₹0.");
      return;
    }
    if (!splitPreview.isValid) {
      fail(`Fix split allocation: ${splitPreview.statusLabel}`);
      return;
    }

    if (notes.length > 500) {
      fail("Notes must be 500 characters or fewer.");
      return;
    }

    if (selectedGroup?.kittyEnabled) {
      const kittyError = kittyExpenseError({
        kind,
        source,
        paidBy,
        requesterId: currentUserId,
        kittyEnabled: selectedGroup.kittyEnabled,
        kittyHolderId,
        splits: splitPreview.splits,
        amount: amountNum,
      });
      if (kittyError) {
        fail(kittyError);
        return;
      }
    }

    setSubmitting(true);
    try {
      const effectiveDate = expenseDate || todayYmd;
      const dayOfMonth = Math.min(
        28,
        Math.max(1, parseInt(effectiveDate.slice(8, 10), 10) || 1)
      );
      const templateSplits =
        splitMethod === "percentage"
          ? activeMemberIds.map((id) => ({
              personId: id,
              share: parseFloat(pctValues[id] || "0") || 0,
            }))
          : splitMethod === "shares"
            ? activeMemberIds.map((id) => ({
                personId: id,
                share: parseFloat(shareValues[id] || "1") || 0,
              }))
            : splitPreview.splits;
      await onSave({
        groupId,
        title: title.trim(),
        amount: Math.round(amountNum * 100) / 100,
        paidBy,
        category,
        expenseDate: effectiveDate,
        notes: notes.trim() || undefined,
        ...(selectedGroup?.kittyEnabled
          ? { kind, source }
          : {}),
        ...(!editingExpense && repeatMonthly
          ? {
              repeatMonthly: true,
              cadence,
              dayOfMonth,
              splitMethod,
              templateSplits,
            }
          : {}),
        ...(prefill?.templateIdToAdvance
          ? { templateIdToAdvance: prefill.templateIdToAdvance }
          : {}),
        splits: splitPreview.splits,
        ...(editingExpense ? { editingExpenseId: editingExpense.id } : {}),
      });
      cancelAndClearDraft();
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
    activeMembers,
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
    splitMethod,
    handleTabChange,
    included,
    handleToggleMember,
    exactValues,
    pctValues,
    shareValues,
    handleExactChange,
    handleExactBlur,
    exactTyped,
    handlePctChange,
    handlePctBlur,
    pctTyped,
    handleShareChange,
    handleGroupChange,
    handleAutoFillEvenly,
    splitPreview,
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
