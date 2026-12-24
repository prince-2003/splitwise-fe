import { CurrencyText } from "@/components/CurrencyText";
import type { Person } from "@/domain/types";
import type { UseExpenseFormResult } from "@/features/expenses/form/types";

/** The amount, percentage or shares control for one person in the split. */
export function MemberShareControl({
  form,
  member: m,
  computed,
}: {
  form: UseExpenseFormResult;
  member: Person;
  computed: { personId: string; share: number } | undefined;
}) {
  return (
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
  );
}
