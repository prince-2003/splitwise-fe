import { formatINR } from "@/domain/ledger/format";
import { Button } from "@/components/Button";
import { CurrencyText } from "@/components/CurrencyText";
import type { UseExpenseFormResult } from "@/features/expenses/form/types";

/** Your share, then the error and buttons pinned to the bottom. */
export function FormFooter({ form, currentUserId, isEditing }: { form: UseExpenseFormResult; currentUserId: string; isEditing: boolean }) {
  return (
    <>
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
            {isEditing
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
          {isEditing ? "Save changes" : "Add expense"}
        </Button>
      </div>
      )}
      </div>
    </>
  );
}
