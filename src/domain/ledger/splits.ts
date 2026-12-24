import { rupeesToPaise, splitEvenBasisPoints, splitEvenPaise } from "@/contract";
import type { SplitMethod } from "@/domain/types";
import { formatINR } from "@/domain/ledger/format";

export interface SplitPreviewInput {
  splitMethod: SplitMethod;
  activeMemberIds: string[];
  amount: number;
  exactValues?: Record<string, string>;
  pctValues?: Record<string, string>;
  shareValues?: Record<string, string>;
}

export interface SplitPreviewResult {
  splits: { personId: string; share: number }[];
  isValid: boolean;
  remainingOk: boolean;
  statusLabel: string;
}

/**
 * Distributes `totalAmount` evenly across `memberIds` using integer cents,
 * assigning remainder cents (+0.01) to the earliest members.
 */
export function buildEvenExactMap(
  memberIds: string[],
  totalAmount: number
): Record<string, string> {
  const map: Record<string, string> = {};
  if (memberIds.length === 0 || totalAmount <= 0) return map;
  const shares = splitEvenPaise(rupeesToPaise(totalAmount), memberIds.length);
  memberIds.forEach((id, i) => {
    map[id] = (shares[i] / 100).toFixed(2);
  });
  return map;
}

/** Keeps the typed amounts and shares what is left of the total among everyone else. */
export function fillExactMap(
  memberIds: string[],
  totalAmount: number,
  values: Record<string, string>,
  typed: string[]
): Record<string, string> {
  const auto = memberIds.filter((id) => !typed.includes(id));
  const map: Record<string, string> = {};
  let typedPaise = 0;
  for (const id of memberIds) {
    if (!typed.includes(id)) continue;
    map[id] = values[id] ?? "";
    typedPaise += rupeesToPaise(parseFloat(map[id]) || 0);
  }
  for (const id of auto) map[id] = "";
  if (totalAmount > 0 && auto.length > 0) {
    const left = Math.max(rupeesToPaise(totalAmount) - typedPaise, 0);
    splitEvenPaise(left, auto.length).forEach((paise, i) => {
      map[auto[i]] = (paise / 100).toFixed(2);
    });
  }
  return map;
}

/**
 * Distributes 100.00% (10,000 basis points) evenly across `memberIds`,
 * assigning remainder basis points (+0.01%) to the earliest members.
 */
export function buildEvenPctMap(memberIds: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  if (memberIds.length === 0) return map;
  const shares = splitEvenBasisPoints(memberIds.length);
  memberIds.forEach((id, i) => {
    map[id] = (shares[i] / 100).toFixed(2);
  });
  return map;
}

/** Strict decimal parse of a typed split entry: blank is 0, junk ("12abc") is NaN. */
function parseSplitEntry(raw: string | undefined): number {
  const t = (raw ?? "").trim();
  if (!t) return 0;
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

function invalidSplitResult(statusLabel: string): SplitPreviewResult {
  return { splits: [], isValid: false, remainingOk: false, statusLabel };
}

/**
 * Pure split allocation calculator supporting equal, exact, percentage, and shares
 * modes with integer-cent precision and remainder cent assignment.
 */
export function computeSplitPreview({
  splitMethod,
  activeMemberIds,
  amount,
  exactValues = {},
  pctValues = {},
  shareValues = {},
}: SplitPreviewInput): SplitPreviewResult {
  const result: { personId: string; share: number }[] = [];
  const amountCents = Math.round(amount * 100);

  if (splitMethod === "equal") {
    const count = activeMemberIds.length;
    if (count > 0 && amountCents > 0) {
      const shares = splitEvenPaise(amountCents, count);
      activeMemberIds.forEach((id, i) => {
        result.push({ personId: id, share: shares[i] / 100 });
      });
    }
    return {
      splits: result,
      isValid: count > 0 && amountCents > 0,
      statusLabel:
        count > 0 && amountCents > 0
          ? `${formatINR(amount / count)} / person`
          : "Select members",
      remainingOk: true,
    };
  }

  const entries = splitMethod === "exact" ? exactValues : splitMethod === "percentage" ? pctValues : shareValues;
  const parsed = activeMemberIds.map((id) => parseSplitEntry(entries[id]));
  if (parsed.some((n) => !Number.isFinite(n))) return invalidSplitResult("Enter valid numbers");
  if (parsed.some((n) => n < 0)) return invalidSplitResult("Amounts can't be negative");
  const parsedById = new Map(activeMemberIds.map((id, i) => [id, parsed[i]]));
  const num = (id: string) => parsedById.get(id) ?? 0;

  if (splitMethod === "exact") {
    let sumCents = 0;
    for (const id of activeMemberIds) {
      const cents = Math.round(num(id) * 100);
      const val = cents / 100;
      sumCents += cents;
      if (val > 0) result.push({ personId: id, share: val });
    }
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
    const positiveIds = activeMemberIds.filter((id) => num(id) > 0);
    for (const id of activeMemberIds) {
      const pct = num(id);
      pctSum = Math.round((pctSum + pct) * 100) / 100;
    }
    let allocatedCents = 0;
    positiveIds.forEach((id, idx) => {
      const pct = num(id);
      const isLast = idx === positiveIds.length - 1;
      const shareCents = isLast
        ? amountCents - allocatedCents
        : Math.round((amountCents * pct) / 100);
      allocatedCents += shareCents;
      result.push({ personId: id, share: shareCents / 100 });
    });
    const diffPct = Math.round((100 - pctSum) * 100) / 100;
    const ok =
      amountCents > 0 &&
      Math.abs(diffPct) <= 0.01 &&
      allocatedCents === amountCents &&
      result.every((r) => r.share >= 0) &&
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

  const positiveShareIds = activeMemberIds.filter((id) => num(id) > 0);
  let totalShares = 0;
  for (const id of positiveShareIds) {
    totalShares += num(id);
  }
  if (totalShares > 0 && amountCents > 0) {
    let allocatedCents = 0;
    positiveShareIds.forEach((id, idx) => {
      const sh = num(id);
      const isLast = idx === positiveShareIds.length - 1;
      const shareCents = isLast
        ? amountCents - allocatedCents
        : Math.floor((amountCents * sh) / totalShares);
      allocatedCents += shareCents;
      result.push({ personId: id, share: shareCents / 100 });
    });
  }
  return {
    splits: result,
    isValid:
      totalShares > 0 &&
      amountCents > 0 &&
      result.length > 0 &&
      result.every((r) => r.share >= 0),
    remainingOk: totalShares > 0,
    statusLabel: totalShares > 0 ? `${totalShares} total shares` : "Enter shares",
  };
}
