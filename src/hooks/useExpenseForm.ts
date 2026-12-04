import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  buildEvenExactMap,
  buildEvenPctMap,
  computeSplitPreview,
  type SplitPreviewResult,
} from "@/core/ledger";
import { isTokenForUser } from "@/core/store";
import type {
  Expense,
  Group,
  GroupTokens,
  Person,
  SplitMethod,
} from "@/core/types";

export interface ExpenseFormSavePayload {
  groupId: string;
  title: string;
  amount: number;
  paidBy: string;
  splits: { personId: string; share: number }[];
  editingExpenseId?: string;
}

export interface UseExpenseFormOptions {
  isOpen: boolean;
  editingExpense?: Expense | null;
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
  splitMethod: SplitMethod;
  handleTabChange: (tabId: SplitMethod) => void;
  included: Record<string, boolean>;
  handleToggleMember: (memberId: string) => void;
  exactValues: Record<string, string>;
  pctValues: Record<string, string>;
  shareValues: Record<string, string>;
  handleExactChange: (memberId: string, value: string) => void;
  handlePctChange: (memberId: string, value: string) => void;
  handleShareChange: (memberId: string, value: string) => void;
  handleGroupChange: (newGroupId: string) => void;
  handleAutoFillEvenly: () => void;
  splitPreview: SplitPreviewResult;
  myShare: number;
  myNetImpact: number;
  error: string;
  setError: (error: string) => void;
  submitting: boolean;
  handleSubmit: (e?: FormEvent) => Promise<void>;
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
  activeGroupId,
  groups,
  people,
  currentUserId,
  tokens,
  onSave,
  onClose,
}: UseExpenseFormOptions): UseExpenseFormResult {
  const writableGroups = useMemo(
    () => groups.filter((g) => isTokenForUser(tokens[g.id], currentUserId, true)),
    [groups, tokens, currentUserId]
  );

  const [groupId, setGroupId] = useState(
    activeGroupId || writableGroups[0]?.id || groups[0]?.id || ""
  );
  const [title, setTitle] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [paidBy, setPaidBy] = useState(
    editingExpense ? editingExpense.paidBy : currentUserId
  );
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  const [submitting, setSubmitting] = useState(false);

  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [exactValues, setExactValues] = useState<Record<string, string>>({});
  const [pctValues, setPctValues] = useState<Record<string, string>>({});
  const [shareValues, setShareValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const selectedGroup = groups.find((g) => g.id === groupId) ?? groups[0];
  const groupMembers = useMemo(
    () =>
      (selectedGroup?.memberIds ?? [])
        .map((id) => people.find((p) => p.id === id))
        .filter((p): p is Person => Boolean(p)),
    [selectedGroup, people]
  );

  const initSessionRef = useRef<string | null>(null);
  const exactCustomizedRef = useRef(false);
  const pctCustomizedRef = useRef(false);
  const shareCustomizedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      initSessionRef.current = null;
      return;
    }

    const sessionKey = editingExpense
      ? `edit:${editingExpense.id}`
      : `new:${activeGroupId ?? ""}`;
    if (initSessionRef.current === sessionKey) return;
    if (!editingExpense && groups.length === 0) return;
    initSessionRef.current = sessionKey;

    setError("");
    setSubmitting(false);

    if (editingExpense) {
      setGroupId(editingExpense.groupId);
      setTitle(editingExpense.title);
      setAmountStr(String(editingExpense.amount));
      setPaidBy(editingExpense.paidBy);
      setSplitMethod("exact");
      exactCustomizedRef.current = true;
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
      setPctValues(buildEvenPctMap(activeIds));
      setShareValues(sh);
    } else {
      const targetGrpId =
        (activeGroupId && isTokenForUser(tokens[activeGroupId], currentUserId, true)
          ? activeGroupId
          : "") ||
        writableGroups[0]?.id ||
        groups[0]?.id ||
        "";
      setGroupId(targetGrpId);
      setTitle("");
      setAmountStr("");
      setPaidBy(currentUserId);
      setSplitMethod("equal");
      exactCustomizedRef.current = false;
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
      setShareValues(buildEvenShareMap(mIds));
    }
  }, [
    isOpen,
    editingExpense,
    activeGroupId,
    groups,
    tokens,
    writableGroups,
    currentUserId,
  ]);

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
    const inc: Record<string, boolean> = {};
    for (const mId of mIds) {
      inc[mId] = true;
    }
    exactCustomizedRef.current = false;
    pctCustomizedRef.current = false;
    shareCustomizedRef.current = false;
    setIncluded(inc);
    setExactValues(buildEvenExactMap(mIds, amountNum));
    setPctValues(buildEvenPctMap(mIds));
    setShareValues(buildEvenShareMap(mIds));
  };

  const handleAmountChange = (nextAmountStr: string) => {
    setAmountStr(nextAmountStr);
    if (!exactCustomizedRef.current) {
      const nextNum = parseFloat(nextAmountStr) || 0;
      setExactValues(buildEvenExactMap(activeMemberIds, nextNum));
    }
  };

  const handleToggleMember = (memberId: string) => {
    const nextIncluded = { ...included, [memberId]: !included[memberId] };
    const nextActiveIds = groupMembers
      .filter((m) => nextIncluded[m.id])
      .map((m) => m.id);

    setIncluded(nextIncluded);
    exactCustomizedRef.current = false;
    pctCustomizedRef.current = false;
    shareCustomizedRef.current = false;
    setPctValues(buildEvenPctMap(nextActiveIds));
    setExactValues(buildEvenExactMap(nextActiveIds, amountNum));
    setShareValues(buildEvenShareMap(nextActiveIds));
  };

  const handleTabChange = (tabId: SplitMethod) => {
    setSplitMethod(tabId);
    if (tabId === "exact" && !exactCustomizedRef.current) {
      setExactValues(buildEvenExactMap(activeMemberIds, amountNum));
    } else if (tabId === "percentage" && !pctCustomizedRef.current) {
      setPctValues(buildEvenPctMap(activeMemberIds));
    } else if (tabId === "shares" && !shareCustomizedRef.current) {
      setShareValues(buildEvenShareMap(activeMemberIds));
    }
  };

  const handleAutoFillEvenly = () => {
    if (splitMethod === "exact") {
      exactCustomizedRef.current = false;
      setExactValues(buildEvenExactMap(activeMemberIds, amountNum));
    } else if (splitMethod === "percentage") {
      pctCustomizedRef.current = false;
      setPctValues(buildEvenPctMap(activeMemberIds));
    } else if (splitMethod === "shares") {
      shareCustomizedRef.current = false;
      setShareValues(buildEvenShareMap(activeMemberIds));
    }
  };

  const handleExactChange = (memberId: string, value: string) => {
    exactCustomizedRef.current = true;
    setExactValues((prev) => ({ ...prev, [memberId]: value }));
  };

  const handlePctChange = (memberId: string, value: string) => {
    pctCustomizedRef.current = true;
    setPctValues((prev) => ({ ...prev, [memberId]: value }));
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

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    setError("");
    if (!groupId) {
      setError("Please select a group.");
      return;
    }
    if (!title.trim()) {
      setError("Please enter a description.");
      return;
    }
    if (amountNum <= 0) {
      setError("Amount must be greater than ₹0.");
      return;
    }
    if (!splitPreview.isValid) {
      setError(`Fix split allocation: ${splitPreview.statusLabel}`);
      return;
    }

    setSubmitting(true);
    try {
      await onSave({
        groupId,
        title: title.trim(),
        amount: Math.round(amountNum * 100) / 100,
        paidBy,
        splits: splitPreview.splits,
        ...(editingExpense ? { editingExpenseId: editingExpense.id } : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save expense.");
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
    splitMethod,
    handleTabChange,
    included,
    handleToggleMember,
    exactValues,
    pctValues,
    shareValues,
    handleExactChange,
    handlePctChange,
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
  };
}
