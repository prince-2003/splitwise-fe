import { useEffect, useState } from "react";
import { CATEGORY_META } from "@/domain/categories";
import { formatShortDate } from "@/domain/ledger/format";
import type { ExpenseCategory } from "@/domain/types";
import { CategoryGlyph, Icon } from "@/components/Icon";
import { KittyModePicker } from "@/features/expenses/form/KittyModePicker";
import type { UseExpenseFormResult } from "@/features/expenses/form/types";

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

/** Description, then category, date, note and repeat. */
export function ExpenseDetailsFields({ form, isOpen, canRepeatMonthly }: { form: UseExpenseFormResult; isOpen: boolean; canRepeatMonthly: boolean }) {
  const [categoryRowOpen, setCategoryRowOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setCategoryRowOpen(false);
      setNotesExpanded(false);
    }
  }, [isOpen]);

  const activeCategoryMeta = CATEGORY_META[form.category] ?? CATEGORY_META.other;
  const showNotesInput = notesExpanded || form.notes.length > 0;
  const repeatDay = Math.min(
    28,
    Math.max(1, parseInt((form.expenseDate || form.todayYmd).slice(8, 10), 10) || 1)
  );
  const isKittyGroup = Boolean(form.selectedGroup?.kittyEnabled);

  return (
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

      {isKittyGroup && <KittyModePicker form={form} />}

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
  );
}
