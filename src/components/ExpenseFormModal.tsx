import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { ModalShell } from "@/components/ModalShell";
import { isTokenForUser, useAppStore } from "@/utils/store";
import { useSplitrData } from "@/queries/useSplitrQueries";
import { formatINR } from "@/utils/ledger";
import type { Expense, SplitMethod } from "@/types";

interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingExpense?: Expense | null;
}

const SPLIT_TABS: { id: SplitMethod; label: string }[] = [
  { id: "equal", label: "Equal" },
  { id: "exact", label: "Exact Amounts" },
  { id: "percentage", label: "Percentages" },
  { id: "shares", label: "Shares" },
];

export function ExpenseFormModal({
  isOpen,
  onClose,
  editingExpense,
}: ExpenseFormModalProps) {
  const {
    currentUser,
    tokens,
    activeGroupId,
    addExpense,
    updateExpense,
  } = useAppStore();

  const { people, groups } = useSplitrData();

  const currentUserId = currentUser?.id ?? "";
  const writableGroups = useMemo(
    () => groups.filter((g) => isTokenForUser(tokens[g.id], currentUserId, true)),
    [groups, tokens, currentUserId]
  );

  const [groupId, setGroupId] = useState(
    activeGroupId || writableGroups[0]?.id || groups[0]?.id || ""
  );
  const [title, setTitle] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [paidBy, setPaidBy] = useState(currentUserId);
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
        .filter(Boolean) as typeof people,
    [selectedGroup, people]
  );

  const initSessionRef = useRef<string | null>(null);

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

      const grp = groups.find((g) => g.id === editingExpense.groupId);
      const inc: Record<string, boolean> = {};
      const ex: Record<string, string> = {};
      const sh: Record<string, string> = {};
      for (const mId of grp?.memberIds ?? []) {
        const sp = editingExpense.splits.find((s) => s.personId === mId);
        inc[mId] = !!sp;
        ex[mId] = sp ? String(sp.share) : "";
        sh[mId] = "1";
      }
      setIncluded(inc);
      setExactValues(ex);
      setPctValues({});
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

      const grp = groups.find((g) => g.id === targetGrpId);
      const inc: Record<string, boolean> = {};
      const sh: Record<string, string> = {};
      const mIds = grp?.memberIds ?? [];
      const eqPct = mIds.length > 0 ? (100 / mIds.length).toFixed(2) : "0";
      const pc: Record<string, string> = {};
      for (const mId of mIds) {
        inc[mId] = true;
        pc[mId] = eqPct;
        sh[mId] = "1";
      }
      setIncluded(inc);
      setExactValues({});
      setPctValues(pc);
      setShareValues(sh);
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

  const handleGroupChange = (newGrpId: string) => {
    setGroupId(newGrpId);
    const grp = groups.find((g) => g.id === newGrpId);
    const mIds = grp?.memberIds ?? [];
    const eqPct = mIds.length > 0 ? (100 / mIds.length).toFixed(2) : "0";
    const inc: Record<string, boolean> = {};
    const pc: Record<string, string> = {};
    const sh: Record<string, string> = {};
    for (const mId of mIds) {
      inc[mId] = true;
      pc[mId] = eqPct;
      sh[mId] = "1";
    }
    setIncluded(inc);
    setExactValues({});
    setPctValues(pc);
    setShareValues(sh);
    if (grp && !grp.memberIds.includes(paidBy)) {
      setPaidBy(grp.memberIds.includes(currentUserId) ? currentUserId : grp.memberIds[0] ?? currentUserId);
    }
  };

  const amountNum = parseFloat(amountStr) || 0;
  const activeMembers = groupMembers.filter((m) => included[m.id]);

  const splitPreview = useMemo(() => {
    const result: { personId: string; share: number }[] = [];

    if (splitMethod === "equal") {
      const count = activeMembers.length;
      if (count > 0 && amountNum > 0) {
        const base = Math.floor((amountNum / count) * 100) / 100;
        let remainder = Math.round((amountNum - base * count) * 100) / 100;
        for (const m of activeMembers) {
          const extra = remainder > 0 ? 0.01 : 0;
          if (remainder > 0) remainder = Math.round((remainder - 0.01) * 100) / 100;
          result.push({
            personId: m.id,
            share: Math.round((base + extra) * 100) / 100,
          });
        }
      }
      return {
        splits: result,
        isValid: count > 0 && amountNum > 0,
        statusLabel:
          count > 0 && amountNum > 0
            ? `${formatINR(amountNum / count)} / person`
            : "Select members",
        remainingOk: true,
      };
    }

    if (splitMethod === "exact") {
      let sumCents = 0;
      for (const m of activeMembers) {
        const cents = Math.round((parseFloat(exactValues[m.id] || "0") || 0) * 100);
        const val = cents / 100;
        sumCents += cents;
        if (val > 0) result.push({ personId: m.id, share: val });
      }
      const amountCents = Math.round(amountNum * 100);
      const diff = (amountCents - sumCents) / 100;
      const ok = amountCents > 0 && sumCents === amountCents && result.length > 0;
      return {
        splits: result,
        isValid: ok,
        remainingOk: sumCents === amountCents,
        statusLabel:
          sumCents === amountCents
            ? "Allocated 100%"
            : diff > 0
            ? `${formatINR(diff)} remaining`
            : `${formatINR(Math.abs(diff))} over`,
      };
    }

    if (splitMethod === "percentage") {
      let pctSum = 0;
      const positiveMembers = activeMembers.filter(
        (m) => (parseFloat(pctValues[m.id] || "0") || 0) > 0
      );
      for (const m of activeMembers) {
        const pct = parseFloat(pctValues[m.id] || "0") || 0;
        pctSum = Math.round((pctSum + pct) * 100) / 100;
      }
      let allocatedCents = 0;
      const amountCents = Math.round(amountNum * 100);
      positiveMembers.forEach((m, idx) => {
        const pct = parseFloat(pctValues[m.id] || "0") || 0;
        const isLast = idx === positiveMembers.length - 1;
        const shareCents = isLast
          ? Math.max(0, amountCents - allocatedCents)
          : Math.round((amountCents * pct) / 100);
        allocatedCents += shareCents;
        result.push({ personId: m.id, share: shareCents / 100 });
      });
      const diffPct = Math.round((100 - pctSum) * 100) / 100;
      const ok =
        amountCents > 0 &&
        Math.abs(diffPct) <= 0.01 &&
        allocatedCents === amountCents &&
        result.length > 0;
      return {
        splits: result,
        isValid: ok,
        remainingOk: Math.abs(diffPct) <= 0.01,
        statusLabel:
          Math.abs(diffPct) <= 0.01
            ? "100% allocated"
            : diffPct > 0
            ? `${diffPct}% remaining`
            : `${Math.abs(diffPct)}% over`,
      };
    }

    let totalShares = 0;
    for (const m of activeMembers) {
      totalShares += Math.max(0, parseFloat(shareValues[m.id] || "0") || 0);
    }
    if (totalShares > 0 && amountNum > 0) {
      let allocated = 0;
      activeMembers.forEach((m, idx) => {
        const sh = Math.max(0, parseFloat(shareValues[m.id] || "0") || 0);
        if (sh <= 0) return;
        const isLast = idx === activeMembers.length - 1;
        const share = isLast
          ? Math.round((amountNum - allocated) * 100) / 100
          : Math.round(((amountNum * sh) / totalShares) * 100) / 100;
        allocated = Math.round((allocated + share) * 100) / 100;
        result.push({ personId: m.id, share });
      });
    }
    return {
      splits: result,
      isValid: totalShares > 0 && amountNum > 0 && result.length > 0,
      remainingOk: totalShares > 0,
      statusLabel: totalShares > 0 ? `${totalShares} total shares` : "Enter shares",
    };
  }, [splitMethod, activeMembers, amountNum, exactValues, pctValues, shareValues]);

  const myShare = useMemo(
    () => splitPreview.splits.find((s) => s.personId === currentUserId)?.share ?? 0,
    [splitPreview.splits, currentUserId]
  );
  const myNetImpact = useMemo(() => {
    if (!currentUserId || amountNum <= 0) return 0;
    const paid = paidBy === currentUserId ? amountNum : 0;
    return Math.round((paid - myShare) * 100) / 100;
  }, [currentUserId, paidBy, amountNum, myShare]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!groupId) return setError("Please select a group.");
    if (!title.trim()) return setError("Please enter a description.");
    if (amountNum <= 0) return setError("Amount must be greater than ₹0.");
    if (!splitPreview.isValid) {
      return setError(`Fix split allocation: ${splitPreview.statusLabel}`);
    }

    setSubmitting(true);
    try {
      const payload = {
        groupId,
        title: title.trim(),
        amount: Math.round(amountNum * 100) / 100,
        paidBy,
        splits: splitPreview.splits,
      };
      if (editingExpense) {
        await updateExpense(groupId, editingExpense.id, payload);
      } else {
        await addExpense(payload);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save expense.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={editingExpense ? "Edit Expense" : "New Expense"}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-5 space-y-4">
        <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E4E4E7] flex items-center gap-2">
          <span className="text-2xl font-semibold text-[#52525B] font-mono-nums">₹</span>
          <input
            type="number"
            step="0.01"
            min="0"
            autoFocus
            onWheel={(e) => e.currentTarget.blur()}
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            placeholder="0.00"
            className="w-full bg-transparent text-3xl font-semibold font-mono-nums text-[#09090B] placeholder:text-[#71717A]/50 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wider text-[#52525B] mb-1">
            Description
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Groceries, Electricity bill, Cab fare"
            className="w-full px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[13px] text-[#09090B] focus:outline-none focus:border-[#09090B]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#52525B] mb-1">
              Group
            </label>
            <select
              value={groupId}
              onChange={(e) => handleGroupChange(e.target.value)}
              disabled={!!editingExpense}
              className="w-full px-3 py-2 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[13px] text-[#09090B] focus:outline-none focus:border-[#09090B] disabled:opacity-60"
            >
              {groups.map((g) => {
                const canWrite = isTokenForUser(tokens[g.id], currentUserId, true);
                return (
                  <option key={g.id} value={g.id} disabled={!canWrite}>
                    {g.name} {!canWrite ? "(View-only)" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-[#52525B] mb-1">
              Paid By
            </label>
            <div className="w-full px-3 py-2 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] text-[13px] text-[#09090B]">
              {currentUser ? `${currentUser.name} (You)` : "You"}
            </div>
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-medium uppercase tracking-wider text-[#52525B]">
              Split Method
            </label>
            <span
              className={`text-[11px] font-mono-nums font-medium ${
                splitPreview.remainingOk ? "text-[#047857]" : "text-[#BE123C]"
              }`}
            >
              {splitPreview.statusLabel}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7]">
            {SPLIT_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSplitMethod(tab.id)}
                className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  splitMethod === tab.id
                    ? "bg-[#09090B] text-white"
                    : "text-[#52525B] hover:text-[#09090B]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="border border-[#E4E4E7] rounded-xl divide-y divide-[#E4E4E7] max-h-48 overflow-y-auto">
            {groupMembers.map((m) => {
              const isInc = !!included[m.id];
              const computed = splitPreview.splits.find((s) => s.personId === m.id);

              return (
                <div
                  key={m.id}
                  className={`px-3 py-2 flex items-center justify-between gap-3 ${
                    isInc ? "bg-[#FFFFFF]" : "bg-[#FAFAFA] opacity-65"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setIncluded((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                    }
                    className="flex items-center gap-2.5 min-w-0 min-h-[28px] cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${
                        isInc
                          ? "bg-[#09090B] border-[#09090B] text-white"
                          : "bg-white border-[#E4E4E7]"
                      }`}
                    >
                      {isInc && <Check size={11} strokeWidth={2.5} />}
                    </span>
                    <span className="text-[13px] font-medium text-[#09090B] truncate">
                      {m.id === currentUserId ? "You" : m.name}
                    </span>
                  </button>

                  {isInc && (
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {splitMethod === "equal" && (
                        <span className="text-[12px] font-mono-nums text-[#09090B]">
                          {computed ? formatINR(computed.share) : "₹0"}
                        </span>
                      )}

                      {splitMethod === "exact" && (
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] text-[#52525B]">₹</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            onWheel={(e) => e.currentTarget.blur()}
                            value={exactValues[m.id] ?? ""}
                            onChange={(e) =>
                              setExactValues((p) => ({ ...p, [m.id]: e.target.value }))
                            }
                            placeholder="0"
                            className="w-20 px-2 py-1 rounded border border-[#E4E4E7] text-right text-[12px] font-mono-nums focus:outline-none focus:border-[#09090B]"
                          />
                        </div>
                      )}

                      {splitMethod === "percentage" && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono-nums text-[#52525B]">
                            {computed ? formatINR(computed.share) : "₹0"}
                          </span>
                          <div className="flex items-center gap-0.5">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              onWheel={(e) => e.currentTarget.blur()}
                              value={pctValues[m.id] ?? ""}
                              onChange={(e) =>
                                setPctValues((p) => ({ ...p, [m.id]: e.target.value }))
                              }
                              placeholder="0"
                              className="w-16 px-2 py-1 rounded border border-[#E4E4E7] text-right text-[12px] font-mono-nums focus:outline-none focus:border-[#09090B]"
                            />
                            <span className="text-[11px] text-[#52525B]">%</span>
                          </div>
                        </div>
                      )}

                      {splitMethod === "shares" && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono-nums text-[#52525B]">
                            {computed ? formatINR(computed.share) : "₹0"}
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              onWheel={(e) => e.currentTarget.blur()}
                              value={shareValues[m.id] ?? "1"}
                              onChange={(e) =>
                                setShareValues((p) => ({ ...p, [m.id]: e.target.value }))
                              }
                              className="w-14 px-2 py-1 rounded border border-[#E4E4E7] text-right text-[12px] font-mono-nums focus:outline-none focus:border-[#09090B]"
                            />
                            <span className="text-[11px] text-[#52525B]">x</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {amountNum > 0 && splitPreview.isValid && currentUserId && (
          <div className="px-3 py-2 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-between text-[12px]">
            <span className="text-[#52525B]">
              Your share: <strong className="font-mono-nums text-[#09090B]">{formatINR(myShare)}</strong>
            </span>
            <span
              className={`font-mono-nums font-semibold ${
                myNetImpact > 0.01
                  ? "text-[#047857]"
                  : myNetImpact < -0.01
                  ? "text-[#BE123C]"
                  : "text-[#52525B]"
              }`}
            >
              {myNetImpact > 0.01
                ? `You get back ${formatINR(myNetImpact)}`
                : myNetImpact < -0.01
                ? `You owe ${formatINR(Math.abs(myNetImpact))}`
                : "Settled"}
            </span>
          </div>
        )}

        {error && (
          <p className="text-[12px] text-[#BE123C] bg-[#FFF1F2] border border-[#BE123C]/20 px-3 py-2 rounded-lg">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg bg-[#FFFFFF] border border-[#E4E4E7] text-[13px] font-medium text-[#09090B] hover:bg-[#FAFAFA] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium hover:bg-[#18181B] disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? "Saving..."
              : editingExpense
              ? "Save Changes"
              : "Add Expense"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
