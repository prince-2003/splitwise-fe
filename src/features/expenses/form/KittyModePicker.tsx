import type { UseExpenseFormResult } from "@/features/expenses/form/types";

/** Trip kitty groups: who the money moves between. */
export function KittyModePicker({ form }: { form: UseExpenseFormResult }) {
  const memberFirstName = (id: string) =>
    (form.groupMembers.find((m) => m.id === id)?.name ?? "Member").split(" ")[0];
  const kittyHolderName = form.isKittyHolder ? "you" : memberFirstName(form.kittyHolderId);

  return (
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
  );
}
