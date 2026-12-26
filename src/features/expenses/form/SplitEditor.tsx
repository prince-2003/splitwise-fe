import { motion } from "motion/react";
import type { SplitMethod } from "@/domain/types";
import { Badge } from "@/components/Badge";
import { Icon } from "@/components/Icon";
import {
  MemberShareControl,
} from "@/features/expenses/form/MemberShareControl";
import type { UseExpenseFormResult } from "@/features/expenses/form/types";

const SPLIT_TABS: { id: SplitMethod; label: string }[] = [
  { id: "equal", label: "Equal" },
  { id: "exact", label: "Exact" },
  { id: "percentage", label: "Percent" },
  { id: "shares", label: "Shares" },
];

/** Split method tabs and the people in the split. */
export function SplitEditor({ form, currentUserId }: { form: UseExpenseFormResult; currentUserId: string }) {
  const showBalanceEvenly =
    (form.splitMethod === "exact" || form.splitMethod === "percentage") &&
    !form.splitPreview.remainingOk &&
    form.amountNum > 0 &&
    form.activeMembers.length > 0;

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-label-sm text-light-on-surface-muted">
          Split method
        </span>

        <div className="flex items-center gap-2.5">
          {showBalanceEvenly && (
            <button
              type="button"
              onClick={form.handleAutoFillEvenly}
              className="text-label-sm font-medium text-light-on-surface-muted hover:text-light-on-surface underline underline-offset-4 transition-colors cursor-pointer rounded focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              Balance evenly
            </button>
          )}
          <Badge
            variant={form.splitPreview.remainingOk ? "emerald" : "coral"}
          >
            {form.splitPreview.statusLabel}
          </Badge>
        </div>
      </div>

      {/* 4-Tab Segmented Control */}
      <div
        role="group"
        aria-label="Split method"
        className="grid grid-cols-4 gap-1 p-1 rounded-full bg-light-surface-subtle"
      >
        {SPLIT_TABS.map((tab) => {
          const active = form.splitMethod === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => form.handleTabChange(tab.id)}
              className={`relative isolate min-h-tap md:min-h-control-sm px-1 sm:px-2 whitespace-nowrap rounded-full text-label-sm font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                active
                  ? "text-on-obsidian"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              {active && (
                <motion.span
                  aria-hidden="true"
                  layoutId="split-method-pill"
                  transition={{ type: "spring", stiffness: 440, damping: 32, mass: 0.85 }}
                  className="absolute inset-0 -z-10 rounded-full bg-obsidian"
                />
              )}
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Member Checklist */}
      <div className="bg-alabaster border border-warm-stone rounded-xl divide-y divide-warm-stone overflow-hidden">
        {form.groupMembers.map((m) => {
          const isInc = !!form.included[m.id];
          const computed = form.splitPreview.splits.find(
            (s) => s.personId === m.id
          );

          return (
            <div
              key={m.id}
              className={`relative px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 sm:gap-3 transition-opacity ${
                isInc ? "bg-light-surface-card" : "bg-alabaster opacity-65"
              }`}
            >
              <button
                type="button"
                onClick={() => form.handleToggleMember(m.id)}
                aria-pressed={isInc}
                className="flex items-center gap-2 min-w-0 min-h-tap-lg md:min-h-control rounded-md cursor-pointer text-left focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
              >
                <span
                  className={`w-5 h-5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                    isInc
                      ? "bg-obsidian border-obsidian text-on-obsidian"
                      : "bg-light-surface-card border-warm-stone"
                  }`}
                >
                  {isInc && <Icon name="check" size={12} />}
                </span>
                <span className="text-body-md font-medium text-light-on-surface truncate">
                  {m.id === currentUserId ? "You" : m.name}
                </span>
              </button>

              {isInc && (
                <MemberShareControl form={form} member={m} computed={computed} />
              )}
              {isInc && form.amountNum > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 bottom-0 h-[3px] rounded-r-full bg-obsidian/55 transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${Math.min(100, ((computed?.share ?? 0) / form.amountNum) * 100)}%` }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
