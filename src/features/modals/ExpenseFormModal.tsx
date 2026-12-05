import { formatINR } from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import type { Expense, SplitMethod } from "@/core/types";
import { useExpenseForm } from "@/hooks/useExpenseForm";
import { useSplitrData } from "@/hooks/useSplitrData";
import { Badge } from "@/ui/Badge";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon } from "@/ui/Icon";
import { SelectDropdown } from "@/ui/SelectDropdown";

export interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingExpense?: Expense | null;
}

const SPLIT_TABS: { id: SplitMethod; label: string }[] = [
  { id: "equal", label: "Equal" },
  { id: "exact", label: "Exact" },
  { id: "percentage", label: "Percent" },
  { id: "shares", label: "Shares" },
];

export function ExpenseFormModal({
  isOpen,
  onClose,
  editingExpense = null,
}: ExpenseFormModalProps) {
  const { currentUser, tokens, activeGroupId, addExpense, updateExpense } =
    useAppStore();
  const { people, groups } = useSplitrData();

  const currentUserId = currentUser?.id ?? "";

  const form = useExpenseForm({
    isOpen,
    editingExpense,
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
          splits: payload.splits,
        });
      } else {
        await addExpense({
          groupId: payload.groupId,
          title: payload.title,
          amount: payload.amount,
          paidBy: payload.paidBy,
          splits: payload.splits,
        });
      }
    },
    onClose,
  });

  const showBalanceEvenly =
    (form.splitMethod === "exact" || form.splitMethod === "percentage") &&
    !form.splitPreview.remainingOk &&
    form.amountNum > 0 &&
    form.activeMembers.length > 0;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingExpense ? "Edit Expense" : "New Expense"}
      maxWidthClass="md:max-w-[520px]"
    >
      <form
        onSubmit={(e) => void form.handleSubmit(e)}
        className="p-4 sm:p-5 space-y-4"
      >
        {/* Hero INR Amount Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="expense-amount"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Amount (INR)
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <div className="bg-alabaster border border-warm-stone rounded-xl px-4 py-3 flex items-center gap-2 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
            <span
              aria-hidden="true"
              className="tabular-mono text-mono-xl text-light-on-surface-muted select-none"
            >
              ₹
            </span>
            <input
              id="expense-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              aria-required="true"
              inputMode="decimal"
              autoFocus
              onWheel={(e) => e.currentTarget.blur()}
              value={form.amountStr}
              onChange={(e) => form.handleAmountChange(e.target.value)}
              placeholder="0.00"
              className="w-full bg-transparent border-0 p-0 tabular-mono text-mono-xl text-light-on-surface placeholder:text-light-on-surface-muted/50 focus:outline-none focus:ring-0"
            />
          </div>
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <label
            htmlFor="expense-description"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Description
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="expense-description"
            type="text"
            required
            aria-required="true"
            value={form.title}
            onChange={(e) => form.setTitle(e.target.value)}
            placeholder="e.g. Groceries, Electricity bill, Cab fare"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        {/* Group + Locked Paid By */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="expense-group"
              className="block text-label-sm text-light-on-surface-muted"
            >
              Group
              <span className="text-coral ml-0.5" aria-hidden="true">
                *
              </span>
            </label>
            <SelectDropdown
              id="expense-group"
              ariaLabel="Group"
              variant="field"
              value={form.groupId}
              onChange={form.handleGroupChange}
              disabled={!!editingExpense}
              options={groups.map((g) => {
                const canWrite = isTokenForUser(tokens[g.id], currentUserId, true);
                return {
                  value: g.id,
                  label: g.name,
                  disabled: !canWrite,
                  hint: !canWrite ? "(View-only)" : undefined,
                };
              })}
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-label-sm text-light-on-surface-muted">
              Paid by
            </span>
            <div className="min-h-[48px] w-full px-3.5 rounded-lg bg-light-surface-subtle border border-warm-stone flex items-center justify-between gap-2 text-body-md text-light-on-surface">
              <span className="truncate font-medium">
                {currentUser ? `${currentUser.name} (You)` : "You"}
              </span>
              <Icon
                name="lock"
                size={15}
                className="text-light-on-surface-muted"
              />
            </div>
          </div>
        </div>

        {/* Split Method */}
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
            role="tablist"
            aria-label="Split method"
            className="grid grid-cols-4 gap-1 p-1 rounded-full bg-alabaster border border-warm-stone"
          >
            {SPLIT_TABS.map((tab) => {
              const active = form.splitMethod === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => form.handleTabChange(tab.id)}
                  className={`min-h-[48px] md:min-h-[40px] px-1 sm:px-2 whitespace-nowrap rounded-full text-[clamp(0.6875rem,0.625rem+0.3vw,0.75rem)] leading-4 tracking-[0.3px] transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                    active
                      ? "bg-obsidian text-on-obsidian"
                      : "text-light-on-surface-muted hover:text-light-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Member Checklist */}
          <div className="bg-alabaster border border-warm-stone rounded-xl divide-y divide-warm-stone max-h-52 overflow-y-auto">
            {form.groupMembers.map((m) => {
              const isInc = !!form.included[m.id];
              const computed = form.splitPreview.splits.find(
                (s) => s.personId === m.id
              );

              return (
                <div
                  key={m.id}
                  className={`px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 sm:gap-3 transition-opacity ${
                    isInc ? "bg-light-surface-card" : "bg-alabaster opacity-65"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => form.handleToggleMember(m.id)}
                    aria-pressed={isInc}
                    className="flex items-center gap-2 min-w-0 min-h-[48px] md:min-h-[40px] rounded-md cursor-pointer text-left focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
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
                    <div className="flex items-center gap-2 shrink-0">
                      {form.splitMethod === "equal" && (
                        <CurrencyText
                          amount={computed ? computed.share : 0}
                          className="text-mono-sm font-semibold text-light-on-surface"
                        />
                      )}

                      {form.splitMethod === "exact" && (
                        <div className="flex items-center gap-1 bg-alabaster border border-warm-stone rounded-lg px-2 sm:px-2.5 py-1.5 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
                          <span className="text-mono-sm font-mono tabular-mono text-light-on-surface-muted">
                            ₹
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            inputMode="decimal"
                            onWheel={(e) => e.currentTarget.blur()}
                            value={form.exactValues[m.id] ?? ""}
                            onChange={(e) =>
                              form.handleExactChange(m.id, e.target.value)
                            }
                            placeholder="0"
                            aria-label={`Exact amount for ${m.name}`}
                            className="w-16 sm:w-20 bg-transparent border-0 p-0 text-right tabular-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-0"
                          />
                        </div>
                      )}

                      {form.splitMethod === "percentage" && (
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <CurrencyText
                            amount={computed ? computed.share : 0}
                            className="text-mono-sm text-light-on-surface-muted"
                          />
                          <div className="flex items-center gap-0.5 bg-alabaster border border-warm-stone rounded-lg px-2 sm:px-2.5 py-1.5 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              inputMode="decimal"
                              onWheel={(e) => e.currentTarget.blur()}
                              value={form.pctValues[m.id] ?? ""}
                              onChange={(e) =>
                                form.handlePctChange(m.id, e.target.value)
                              }
                              placeholder="0"
                              aria-label={`Percentage for ${m.name}`}
                              className="w-11 sm:w-14 bg-transparent border-0 p-0 text-right tabular-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-0"
                            />
                            <span className="text-mono-sm font-mono tabular-mono text-light-on-surface-muted">
                              %
                            </span>
                          </div>
                        </div>
                      )}

                      {form.splitMethod === "shares" && (() => {
                        const currentShare =
                          parseFloat(form.shareValues[m.id] ?? "1") || 0;
                        const stepShare = (delta: number) => {
                          const next = Math.max(0, currentShare + delta);
                          const rounded = Math.round(next * 100) / 100;
                          form.handleShareChange(m.id, String(rounded));
                        };
                        return (
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <CurrencyText
                              amount={computed ? computed.share : 0}
                              className="text-mono-sm text-light-on-surface-muted"
                            />
                            <div className="flex items-center gap-0.5 bg-alabaster border border-warm-stone rounded-lg p-0.5 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
                              <button
                                type="button"
                                onClick={() => stepShare(-1)}
                                disabled={currentShare <= 0}
                                aria-label={`Decrease shares for ${m.name}`}
                                className="w-8 h-8 min-w-[32px] min-h-[32px] rounded-md flex items-center justify-center text-body-md font-semibold text-light-on-surface hover:bg-warm-stone/60 transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-obsidian"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                inputMode="decimal"
                                onWheel={(e) => e.currentTarget.blur()}
                                value={form.shareValues[m.id] ?? "1"}
                                onChange={(e) =>
                                  form.handleShareChange(m.id, e.target.value)
                                }
                                aria-label={`Shares for ${m.name}`}
                                className="w-10 sm:w-11 bg-transparent border-0 p-0 text-center tabular-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-0"
                              />
                              <button
                                type="button"
                                onClick={() => stepShare(1)}
                                aria-label={`Increase shares for ${m.name}`}
                                className="w-8 h-8 min-w-[32px] min-h-[32px] rounded-md flex items-center justify-center text-body-md font-semibold text-light-on-surface hover:bg-warm-stone/60 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-obsidian"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Share & Impact Bar */}
        <div
          className={`min-h-[46px] px-3 sm:px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-body-sm transition-[color,background-color,border-color,opacity] duration-150 ${
            form.amountNum > 0 && form.splitPreview.isValid && currentUserId
              ? form.splitPreview.remainingOk
                ? "bg-alabaster border-warm-stone opacity-100"
                : "bg-coral-tint/40 border-coral/25 opacity-95"
              : "bg-alabaster border-warm-stone opacity-85"
          }`}
        >
          {form.amountNum > 0 && form.splitPreview.isValid && currentUserId ? (
            <>
              <span className="text-light-on-surface-muted">
                Your share:{" "}
                <CurrencyText
                  amount={form.myShare}
                  className="font-semibold text-light-on-surface"
                />
              </span>
              <span
                className={`tabular-mono font-semibold ${
                  form.myNetImpact > 0.01
                    ? "text-light-success"
                    : form.myNetImpact < -0.01
                      ? "text-light-error"
                      : "text-light-on-surface-muted"
                }`}
              >
                {form.myNetImpact > 0.01
                  ? `You get back ${formatINR(form.myNetImpact)}`
                  : form.myNetImpact < -0.01
                    ? `You owe ${formatINR(Math.abs(form.myNetImpact))}`
                    : "Settled"}
              </span>
            </>
          ) : (
            <span className="text-light-on-surface-muted">
              {form.amountNum <= 0
                ? "Enter an amount above to preview your share"
                : "Complete the split above to preview your share"}
            </span>
          )}
        </div>

        {form.error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {form.error}
          </p>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-warm-stone">
          <Button
            variant="secondary"
            disabled={form.submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={form.submitting}
            loadingText="Saving..."
          >
            {editingExpense ? "Save Changes" : "Add Expense"}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
