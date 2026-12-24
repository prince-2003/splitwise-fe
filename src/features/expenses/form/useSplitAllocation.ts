import { useCallback, useMemo, useRef, useState } from "react";
import {
  buildEvenPctMap,
  computeSplitPreview,
  fillExactMap,
} from "@/domain/ledger/splits";
import type { Person, SplitMethod } from "@/domain/types";
import type { SplitState } from "@/features/expenses/form/initialValues";
import { allToOne, buildEvenShareMap } from "@/features/expenses/form/splitMaps";

/** Who is in the split and how much each one carries, for all four methods. */
export function useSplitAllocation(groupMembers: Person[], amountNum: number) {
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [exactValues, setExactValues] = useState<Record<string, string>>({});
  const [exactTyped, setExactTyped] = useState<string[]>([]);
  const [pctValues, setPctValues] = useState<Record<string, string>>({});
  const [pctTyped, setPctTyped] = useState<string[]>([]);
  const [shareValues, setShareValues] = useState<Record<string, string>>({});
  const pctCustomizedRef = useRef(false);
  const shareCustomizedRef = useRef(false);

  const activeMembers = useMemo(
    () => groupMembers.filter((m) => included[m.id]),
    [groupMembers, included]
  );
  const activeMemberIds = useMemo(() => activeMembers.map((m) => m.id), [activeMembers]);

  const load = useCallback((next: SplitState) => {
    setSplitMethod(next.splitMethod);
    setIncluded(next.included);
    setExactValues(next.exactValues);
    setExactTyped(next.exactTyped);
    setPctValues(next.pctValues);
    setPctTyped(next.pctTyped);
    setShareValues(next.shareValues);
    pctCustomizedRef.current = next.pctCustomized;
    shareCustomizedRef.current = next.shareCustomized;
  }, []);

  /** Forget hand-typed values and share evenly between `ids`. */
  const redistribute = (ids: string[]) => {
    setExactTyped([]);
    pctCustomizedRef.current = false;
    shareCustomizedRef.current = false;
    setExactValues(fillExactMap(ids, amountNum, {}, []));
    setPctValues(buildEvenPctMap(ids));
    setPctTyped([]);
    setShareValues(buildEvenShareMap(ids));
  };

  const includeOnly = (memberIds: string[]) => {
    setIncluded(Object.fromEntries(memberIds.map((id) => [id, true])));
    redistribute(memberIds);
  };

  const handleToggleMember = (memberId: string) => {
    const next = { ...included, [memberId]: !included[memberId] };
    setIncluded(next);
    redistribute(groupMembers.filter((m) => next[m.id]).map((m) => m.id));
  };

  /** Everything goes to one person, as a 100% split. */
  const assignAllTo = (memberIds: string[], targetId: string) => {
    const { included: inc, pct } = allToOne(memberIds, targetId);
    setExactTyped([]);
    pctCustomizedRef.current = true;
    shareCustomizedRef.current = false;
    setSplitMethod("percentage");
    setIncluded(inc);
    setExactValues({});
    setPctValues(pct);
    setPctTyped(Object.keys(pct));
  };

  const refillExact = (total: number) =>
    setExactValues((prev) => fillExactMap(activeMemberIds, total, prev, exactTyped));

  const handleTabChange = (tabId: SplitMethod) => {
    setSplitMethod(tabId);
    if (tabId === "exact") {
      refillExact(amountNum);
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

  /** A typed field stays; the untouched ones share what is left of `total`. */
  const typeInto = (
    memberId: string,
    value: string,
    total: number,
    alreadyTyped: string[],
    setTyped: (ids: string[]) => void,
    setValues: typeof setExactValues
  ) => {
    const others = alreadyTyped.filter((id) => id !== memberId);
    const typed = value === "" ? others : [...others, memberId];
    // An emptied field stays empty while it has focus, so it can be retyped.
    const fillIds =
      value === "" ? activeMemberIds.filter((id) => id !== memberId) : activeMemberIds;
    setTyped(typed);
    setValues((prev) => ({
      ...prev,
      [memberId]: value,
      ...fillExactMap(fillIds, total, { ...prev, [memberId]: value }, typed),
    }));
  };

  const handleExactChange = (memberId: string, value: string) =>
    typeInto(memberId, value, amountNum, exactTyped, setExactTyped, setExactValues);
  const handleExactBlur = () => refillExact(amountNum);

  // Percentages fill in like exact amounts, out of 100.
  const handlePctChange = (memberId: string, value: string) => {
    pctCustomizedRef.current = true;
    typeInto(memberId, value, 100, pctTyped, setPctTyped, setPctValues);
  };
  const handlePctBlur = () =>
    setPctValues((prev) => fillExactMap(activeMemberIds, 100, prev, pctTyped));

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

  return {
    splitMethod,
    included,
    exactValues,
    exactTyped,
    pctValues,
    pctTyped,
    shareValues,
    activeMembers,
    activeMemberIds,
    splitPreview,
    load,
    includeOnly,
    assignAllTo,
    refillExact,
    handleToggleMember,
    handleTabChange,
    handleAutoFillEvenly,
    handleExactChange,
    handleExactBlur,
    handlePctChange,
    handlePctBlur,
    handleShareChange,
  };
}
