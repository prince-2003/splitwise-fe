import type { RecurringTemplate, TemplateCadence } from "@/domain/types";
import { computeSplitPreview } from "@/domain/ledger/splits";
import { toPaise } from "@/domain/ledger/balances";

/**
 * Returns true if an active recurring template is due on or before the end of today.
 */
export function isRecurringTemplateDue(
  template: Pick<RecurringTemplate, "paused" | "nextDueDate">,
  now: Date = new Date()
): boolean {
  if (template.paused || !template.nextDueDate) return false;
  const raw = String(template.nextDueDate).trim();
  const ymdMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (ymdMatch) {
    const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(now.getDate()).padStart(2, "0")}`;
    return ymdMatch[1] <= todayYmd;
  }
  const due = new Date(raw);
  if (Number.isNaN(due.getTime())) return false;
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  return due <= endOfToday;
}

/**
 * Computes the next monthly due date (YYYY-MM-DD) clamped to day 1..28.
 */
export function computeNextMonthlyDueDate(
  baseYmd: string,
  dayOfMonth: number
): string {
  const clampedDay = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
  const parsed = new Date(`${baseYmd.slice(0, 10)}T00:00:00`);
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const nextMonth = new Date(base.getFullYear(), base.getMonth() + 1, clampedDay);
  const y = nextMonth.getFullYear();
  const m = String(nextMonth.getMonth() + 1).padStart(2, "0");
  const d = String(nextMonth.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Computes the next due date (YYYY-MM-DD) for a weekly or monthly template.
 */
export function computeNextDueDate(
  baseYmd: string,
  cadence: TemplateCadence,
  dayOfMonth: number
): string {
  if (cadence === "weekly") {
    const parsed = new Date(`${baseYmd.slice(0, 10)}T00:00:00`);
    const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    const nextWeek = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 7);
    const y = nextWeek.getFullYear();
    const m = String(nextWeek.getMonth() + 1).padStart(2, "0");
    const d = String(nextWeek.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return computeNextMonthlyDueDate(baseYmd, dayOfMonth);
}

/**
 * Resolves a RecurringTemplate's splitMethod & split definitions into exact INR shares
 * summing to template.amount with integer-paise precision.
 */
export function resolveTemplateInrSplits(
  template: Pick<RecurringTemplate, "amount" | "splitMethod" | "splits">
): { personId: string; share: number }[] {
  const memberIds = template.splits.map((s) => s.personId);
  if (memberIds.length === 0) return [];
  const amountPaise = toPaise(template.amount);
  const splitSumPaise = template.splits.reduce(
    (sum, s) => sum + toPaise(s.share),
    0
  );

  if (template.splitMethod === "exact") {
    return template.splits.map((s) => ({
      personId: s.personId,
      share: s.share,
    }));
  }

  if (template.splitMethod === "equal") {
    if (splitSumPaise === amountPaise) {
      return template.splits.map((s) => ({
        personId: s.personId,
        share: s.share,
      }));
    }
    return computeSplitPreview({
      splitMethod: "equal",
      activeMemberIds: memberIds,
      amount: template.amount,
    }).splits;
  }

  if (template.splitMethod === "percentage") {
    const pctValues: Record<string, string> = {};
    for (const s of template.splits) pctValues[s.personId] = String(s.share);
    return computeSplitPreview({
      splitMethod: "percentage",
      activeMemberIds: memberIds,
      amount: template.amount,
      pctValues,
    }).splits;
  }

  const shareValues: Record<string, string> = {};
  for (const s of template.splits) shareValues[s.personId] = String(s.share);
  return computeSplitPreview({
    splitMethod: "shares",
    activeMemberIds: memberIds,
    amount: template.amount,
    shareValues,
  }).splits;
}
