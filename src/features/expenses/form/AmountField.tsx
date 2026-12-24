import type { UseExpenseFormResult } from "@/features/expenses/form/types";

/** The large rupee amount input. */
export function AmountField({ form }: { form: UseExpenseFormResult }) {
  return (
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
  );
}
