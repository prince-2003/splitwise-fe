import { useEffect, useState } from "react";
import { CATEGORY_META } from "@/domain/categories";
import {
  computeNextDueDate,
  formatINR,
  formatShortDate,
} from "@/domain/ledger";
import { isTokenForUser, useAppStore } from "@/store";
import type { Expense, ExpenseCategory, SplitMethod } from "@/domain/types";
import {
  useExpenseForm,
  type ExpenseFormPrefill,
} from "@/features/expenses/useExpenseForm";
import { useSplitrData } from "@/lib/useSplitrData";
import { Badge } from "@/components/Badge";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { CurrencyText } from "@/components/CurrencyText";
import { CategoryGlyph, Icon } from "@/components/Icon";
import { SelectDropdown } from "@/components/SelectDropdown";

function formatDatePillLabel(ymd: string, todayYmd: string): string {
  if (!ymd || ymd === todayYmd) return "Today";
  const d = new Date(`${todayYmd}T00:00:00`);
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  if (ymd === `${y}-${m}-${day}`) return "Yesterday";
  return formatShortDate(ymd);
}

export interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingExpense?: Expense | null;
  prefill?: ExpenseFormPrefill | null;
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
  const { people, groups } = useSplitrData();

  const [categoryRowOpen, setCategoryRowOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);

  const currentUserId = currentUser?.id ?? "";

  useEffect(() => {
    if (!isOpen) {
      setCategoryRowOpen(false);
      setNotesExpanded(false);
    }
  }, [isOpen]);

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

  const activeCategoryMeta = CATEGORY_META[form.category] ?? CATEGORY_META.other;
  const showNotesInput = notesExpanded || form.notes.length > 0;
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
  const repeatDay = Math.min(
    28,
    Math.max(1, parseInt((form.expenseDate || form.todayYmd).slice(8, 10), 10) || 1)
  );
  const isKittyGroup = Boolean(form.selectedGroup?.kittyEnabled);
  const memberFirstName = (id: string) =>
    (form.groupMembers.find((m) => m.id === id)?.name ?? "Member").split(" ")[0];
  const payerName = memberFirstName(form.paidBy);
  const kittyHolderName = form.isKittyHolder ? "you" : memberFirstName(form.kittyHolderId);

  const showBalanceEvenly =
    (form.splitMethod === "exact" || form.splitMethod === "percentage") &&
    !form.splitPreview.remainingOk &&
    form.amountNum > 0 &&
    form.activeMembers.length > 0;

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
        {/* Hero INR Amount Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="expense-amount"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Amount (INR)
            <span className="text-light-error ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <label className="bg-alabaster border border-light-outline-input rounded-xl px-4 py-3 flex items-center gap-2 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
            <span
              aria-hidden="true"
              className="text-mono-xl text-light-on-surface-muted select-none"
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
              className="w-full bg-transparent border-0 p-0 text-mono-xl text-light-on-surface placeholder:text-light-on-surface-muted/50 focus:outline-none focus:ring-0"
            />
          </label>
        </div>

        {/* Description + Compact Metadata Strip */}
        <div className="space-y-2">
          <div className="space-y-1.5">
            <label
              htmlFor="expense-description"
              className="block text-label-sm text-light-on-surface-muted"
            >
              Description
              <span className="text-light-error ml-0.5" aria-hidden="true">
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
              className="min-h-tap-lg w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
            />
          </div>

          {/* Metadata strip: one scrollable row (category, date, note, repeat) */}
          <div className="-mx-4 sm:-mx-5 px-4 sm:px-5 flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-x-contain">
            <button
              type="button"
              aria-expanded={categoryRowOpen}
              onClick={() => setCategoryRowOpen((prev) => !prev)}
              className={`min-h-tap md:min-h-control-sm px-3 rounded-full border text-label-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                categoryRowOpen
                  ? "bg-obsidian text-on-obsidian border-obsidian"
                  : "bg-light-surface-subtle border-transparent text-light-on-surface hover:bg-warm-stone/60"
              }`}
            >
              <CategoryGlyph category={form.category} size={14} />
              <span>{activeCategoryMeta.label}</span>
              <Icon
                name={categoryRowOpen ? "expand_less" : "expand_more"}
                size={14}
              />
            </button>

            <label className="relative min-h-tap md:min-h-control-sm px-3 rounded-full border border-transparent bg-light-surface-subtle text-label-sm font-semibold text-light-on-surface hover:bg-warm-stone/60 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer focus-within:ring-2 focus-within:ring-obsidian/20 focus-within:border-obsidian">
              <Icon
                name="calendar"
                size={14}
                className="text-light-on-surface-muted"
              />
              <span>{formatDatePillLabel(form.expenseDate, form.todayYmd)}</span>
              <input
                type="date"
                aria-label="Expense date"
                max={form.todayYmd}
                value={form.expenseDate}
                onChange={(e) => {
                  if (e.target.value) {
                    form.setExpenseDate(e.target.value);
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </label>

            <button
              type="button"
              aria-expanded={showNotesInput}
              onClick={() => setNotesExpanded((prev) => !prev)}
              className={`min-h-tap md:min-h-control-sm px-3 rounded-full border text-label-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                form.notes.trim()
                  ? "bg-light-surface-subtle border-obsidian/40 text-light-on-surface"
                  : "bg-light-surface-subtle border-transparent text-light-on-surface hover:bg-warm-stone/60"
              }`}
            >
              <Icon name="edit" size={13} />
              <span>{form.notes.trim() ? "Note" : "Add note"}</span>
            </button>

            {canRepeatMonthly && (
              <button
                type="button"
                aria-pressed={form.repeatMonthly}
                onClick={() => form.setRepeatMonthly(!form.repeatMonthly)}
                className={`min-h-tap md:min-h-control-sm px-3 rounded-full border text-label-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                  form.repeatMonthly
                    ? "bg-obsidian text-on-obsidian border-obsidian"
                    : "bg-light-surface-subtle border-transparent text-light-on-surface hover:bg-warm-stone/60"
                }`}
              >
                <Icon name="repeat" size={13} />
                <span>
                  {form.repeatMonthly
                    ? form.cadence === "weekly"
                      ? "Repeat weekly"
                      : `Repeat monthly · day ${repeatDay}`
                    : "Repeat monthly"}
                </span>
              </button>
            )}
          </div>

          {canRepeatMonthly && form.repeatMonthly && (
            <div
              role="group"
              aria-label="Repeat cadence"
              className="flex flex-wrap items-center gap-1.5"
            >
              <span className="text-caption text-light-on-surface-muted mr-1">
                Cadence:
              </span>
              {(["monthly", "weekly"] as const).map((cad) => {
                const selected = form.cadence === cad;
                return (
                  <button
                    key={cad}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => form.setCadence(cad)}
                    className={`min-h-tap md:min-h-[30px] px-2.5 rounded-full text-caption font-semibold transition-colors cursor-pointer ${
                      selected
                        ? "bg-obsidian text-on-obsidian"
                        : "bg-alabaster border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface"
                    }`}
                  >
                    {cad === "monthly" ? "Monthly" : "Weekly"}
                  </button>
                );
              })}
            </div>
          )}

          {isKittyGroup && (
            <div className="space-y-1.5 pt-0.5">
              <div
                role="group"
                aria-label="Trip Kitty mode"
                className="flex flex-wrap items-center gap-1.5"
              >
                {(
                  [
                    {
                      id: "personal",
                      label: "Personal",
                      active: form.kind === "standard" && form.source === "personal",
                      // Only the holder spends from or refunds the pool; anyone, holder included, tops it up.
                      visible: true,
                    },
                    {
                      id: "kitty_spend",
                      label: "Pay from Kitty",
                      active: form.kind === "standard" && form.source === "kitty",
                      visible: form.isKittyHolder,
                    },
                    {
                      id: "kitty_topup",
                      label: "Top up Kitty",
                      active: form.kind === "kitty_topup",
                      visible: Boolean(form.kittyHolderId),
                    },
                    {
                      id: "kitty_refund",
                      label: "Refund Kitty",
                      active: form.kind === "kitty_refund",
                      visible: form.isKittyHolder,
                    },
                  ] as const
                )
                  .filter((opt) => opt.visible || opt.active)
                  .map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={opt.active}
                      onClick={() => form.selectKittyMode(opt.id)}
                      className={`min-h-tap md:min-h-[30px] px-2.5 rounded-full text-caption font-semibold transition-colors cursor-pointer ${
                        opt.active
                          ? "bg-emerald-tint text-on-emerald-tint border border-emerald/35"
                          : "bg-alabaster border border-warm-stone text-light-on-surface-muted hover:text-light-on-surface"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
              </div>
              <p className="text-caption text-light-on-surface-muted" data-testid="kitty-mode-help">
                {!form.kittyHolderId
                  ? "Choose a kitty holder in group settings to use the trip kitty."
                  : form.kind === "kitty_topup"
                    ? form.isKittyHolder
                      ? "Your own money into the kitty you hold. It counts as your share."
                      : `Your own money into the kitty. Split 100% to ${kittyHolderName}.`
                    : form.kind === "kitty_refund"
                      ? "Returns what's left in the kitty to members. Can't exceed the remaining pool."
                      : form.source === "kitty"
                        ? "Paid out of the kitty you hold. Going over the pool is fine. It just turns negative."
                        : form.isKittyHolder
                          ? "You hold the kitty: pay from it or refund what's left."
                          : `${kittyHolderName} holds the kitty. Only they can pay from or refund it.`}
              </p>
            </div>
          )}

          {categoryRowOpen && (
            <div
              role="group"
              aria-label="Choose category"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
            >
              {(
                Object.entries(CATEGORY_META) as [
                  ExpenseCategory,
                  (typeof CATEGORY_META)[ExpenseCategory],
                ][]
              ).map(([catKey, meta]) => {
                const selected = form.category === catKey;
                return (
                  <button
                    key={catKey}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      form.setCategory(catKey);
                      setCategoryRowOpen(false);
                    }}
                    className={`min-h-tap md:min-h-control-sm px-3 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                      selected
                        ? "bg-obsidian text-on-obsidian"
                        : "bg-light-surface-subtle text-light-on-surface-muted hover:text-light-on-surface"
                    }`}
                  >
                    <Icon name={meta.iconName} size={14} />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {showNotesInput && (
            <div className="space-y-1">
              <label htmlFor="expense-notes" className="sr-only">
                Expense notes
              </label>
              <textarea
                id="expense-notes"
                rows={2}
                maxLength={500}
                value={form.notes}
                onChange={(e) => form.setNotes(e.target.value)}
                placeholder="Add a note"
                className="w-full px-3.5 py-2 rounded-lg bg-alabaster border border-light-outline-input text-body-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 resize-none"
              />
              <p className="text-right text-caption text-light-on-surface-muted">
                {form.notes.length}/500
              </p>
            </div>
          )}
        </div>

        {/* Group + Paid By */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="expense-group"
              className="block text-label-sm text-light-on-surface-muted"
            >
              Group
              <span className="text-light-error ml-0.5" aria-hidden="true">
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
                const canWrite =
                  !g.archivedAt &&
                  isTokenForUser(tokens[g.id], currentUserId, true);
                return {
                  value: g.id,
                  label: g.name,
                  disabled: !canWrite,
                  hint: g.archivedAt
                    ? "(Archived)"
                    : !canWrite
                      ? "(View-only)"
                      : undefined,
                };
              })}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="expense-paid-by"
              className="block text-label-sm text-light-on-surface-muted"
            >
              Paid by
            </label>
            <SelectDropdown
              id="expense-paid-by"
              ariaLabel="Paid by"
              variant="field"
              value={form.paidBy}
              onChange={form.setPaidBy}
              options={form.groupMembers.map((m) => ({
                value: m.id,
                label: m.id === currentUserId ? `${m.name} (You)` : m.name,
              }))}
            />
            {form.paidBy !== currentUserId && (
              <p
                className="text-caption text-light-on-surface-muted"
                data-testid="pending-payer-note"
              >
                {payerName} confirms it before it counts.
              </p>
            )}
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
                  className={`min-h-tap md:min-h-control-sm px-1 sm:px-2 whitespace-nowrap rounded-full text-label-sm font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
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
          <div className="bg-alabaster border border-warm-stone rounded-xl divide-y divide-warm-stone overflow-hidden">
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
                    <div className="flex items-center gap-2 shrink-0">
                      {form.splitMethod === "equal" && (
                        <CurrencyText
                          amount={computed ? computed.share : 0}
                          className="text-mono-sm font-semibold text-light-on-surface"
                        />
                      )}

                      {form.splitMethod === "exact" && (
                        <label className="min-h-tap md:min-h-control-sm flex items-center gap-1 bg-alabaster border border-light-outline-input rounded-lg px-2 sm:px-2.5 py-1.5 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
                          <span className="text-mono-sm text-light-on-surface-muted">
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
                            onFocus={(e) => e.currentTarget.select()}
                            onBlur={form.handleExactBlur}
                            placeholder="0"
                            aria-label={`Exact amount for ${m.name}`}
                            // Muted amounts are filled in for you and change as others are typed.
                            className={`w-16 sm:w-20 bg-transparent border-0 p-0 text-right text-mono-sm focus:outline-none focus:ring-0 ${
                              form.exactTyped.includes(m.id)
                                ? "text-light-on-surface"
                                : "text-light-on-surface-muted"
                            }`}
                          />
                        </label>
                      )}

                      {form.splitMethod === "percentage" && (
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <CurrencyText
                            amount={computed ? computed.share : 0}
                            className="text-mono-sm text-light-on-surface-muted"
                          />
                          <label className="min-h-tap md:min-h-control-sm flex items-center gap-0.5 bg-alabaster border border-light-outline-input rounded-lg px-2 sm:px-2.5 py-1.5 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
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
                              onFocus={(e) => e.currentTarget.select()}
                              onBlur={form.handlePctBlur}
                              placeholder="0"
                              aria-label={`Percentage for ${m.name}`}
                              className={`w-11 sm:w-14 bg-transparent border-0 p-0 text-right text-mono-sm focus:outline-none focus:ring-0 ${
                                form.pctTyped.includes(m.id)
                                  ? "text-light-on-surface"
                                  : "text-light-on-surface-muted"
                              }`}
                            />
                            <span className="text-mono-sm text-light-on-surface-muted">
                              %
                            </span>
                          </label>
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
                            <div className="flex items-center gap-0.5 bg-alabaster border border-light-outline-input rounded-lg p-0.5 focus-within:border-obsidian focus-within:ring-2 focus-within:ring-obsidian/20">
                              <button
                                type="button"
                                onClick={() => stepShare(-1)}
                                disabled={currentShare <= 0}
                                aria-label={`Decrease shares for ${m.name}`}
                                className="w-11 h-11 md:w-8 md:h-8 min-w-tap min-h-tap md:min-w-[32px] md:min-h-[32px] rounded-md flex items-center justify-center text-body-md font-semibold text-light-on-surface hover:bg-warm-stone/60 transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-obsidian"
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
                                className="min-h-tap md:min-h-[32px] w-10 sm:w-11 bg-transparent border-0 p-0 text-center text-mono-sm text-light-on-surface focus:outline-none focus:ring-0"
                              />
                              <button
                                type="button"
                                onClick={() => stepShare(1)}
                                aria-label={`Increase shares for ${m.name}`}
                                className="w-11 h-11 md:w-8 md:h-8 min-w-tap min-h-tap md:min-w-[32px] md:min-h-[32px] rounded-md flex items-center justify-center text-body-md font-semibold text-light-on-surface hover:bg-warm-stone/60 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-obsidian"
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
          className={`min-h-tap px-3.5 py-2.5 rounded-xl flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-body-sm transition-[color,background-color,opacity] duration-150 ${
            form.amountNum > 0 && form.splitPreview.isValid && currentUserId
              ? form.splitPreview.remainingOk
                ? "bg-light-surface-subtle"
                : "bg-coral-tint"
              : "bg-light-surface-subtle opacity-85"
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
                className={`font-semibold ${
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
                ? "Your share appears here"
                : "Finish the split to see your share"}
            </span>
          )}
        </div>

        {/* Pinned so the error and the buttons stay in view on a long form. */}
        <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-4 sm:px-5 py-3 space-y-2.5 bg-light-surface-card border-t border-warm-stone">
        {form.error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {form.error}
          </p>
        )}

        {/* Actions */}
        {form.confirmDiscard ? (
          <div
            role="alertdialog"
            aria-labelledby="expense-discard-title"
            ref={(el) => el?.scrollIntoView?.({ block: "nearest" })}
            className="space-y-2.5"
          >
            <p
              id="expense-discard-title"
              className="text-body-sm text-on-amber-tint bg-amber-tint border border-amber/30 rounded-xl px-3.5 py-2.5"
            >
              {editingExpense
                ? "Discard your changes to this expense?"
                : "Discard this expense? What you've entered will be lost."}
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <Button variant="danger" onClick={form.discardAndClose}>
                Discard
              </Button>
              <Button variant="primary" autoFocus onClick={form.keepEditing}>
                Keep editing
              </Button>
            </div>
          </div>
        ) : (
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="ghost"
            disabled={form.submitting}
            onClick={form.handleClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={form.submitting}
            loadingText="Saving..."
          >
            {editingExpense ? "Save changes" : "Add expense"}
          </Button>
        </div>
        )}
        </div>
      </form>
    </BottomSheet>
  );
}
