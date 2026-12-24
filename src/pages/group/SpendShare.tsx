import { useState } from "react";
import { computeMemberSpend } from "@/domain/ledger/balances";
import { formatINR } from "@/domain/ledger/format";
import type { Expense, Person } from "@/domain/types";
import { BottomSheet } from "@/components/BottomSheet";
import { CurrencyText } from "@/components/CurrencyText";
import { Icon } from "@/components/Icon";

interface SpendShareProps {
  expenses: Expense[];
  people: Person[];
  memberIds: string[];
  currentUserId: string;
  /** Older expenses exist that are not loaded yet. */
  partial?: boolean;
}

/** "Your share" under the group title, opening everyone's share of the spending. */
export function SpendShare({
  expenses,
  people,
  memberIds,
  currentUserId,
  partial = false,
}: SpendShareProps) {
  const [open, setOpen] = useState(false);
  const { totalPaise, kittyPaise, share, paid } = computeMemberSpend(expenses);
  if (totalPaise === 0) return null;

  // Former members stay listed so the shares still add up to the total.
  const ids = [...new Set([...memberIds, ...Object.keys(share), ...Object.keys(paid)])];
  const nameOf = (id: string) => {
    if (id === currentUserId) return "You";
    const person = people.find((p) => p.id === id);
    if (!person) return "Former member";
    return person.deleted ? "Deleted user" : person.name;
  };

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="-ml-1 px-1 min-h-tap md:min-h-control-sm inline-flex items-center gap-1 rounded-md text-label-sm font-semibold text-light-on-surface cursor-pointer hover:opacity-80 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <span>
          {currentUserId
            ? `Your share ${formatINR((share[currentUserId] ?? 0) / 100)}`
            : "Spending by person"}
        </span>
        <Icon name="chevron_right" size={16} className="text-light-on-surface-muted" />
      </button>

      <BottomSheet isOpen={open} onClose={() => setOpen(false)} title="Spending by person">
        <div className="px-4 pb-5">
          <ul className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone">
            {ids.map((id) => (
              <li key={id} className="min-h-tap-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-body-md font-medium text-light-on-surface truncate">
                    {nameOf(id)}
                  </span>
                  <span className="block text-body-sm text-light-on-surface-muted">
                    Paid {formatINR((paid[id] ?? 0) / 100)}
                  </span>
                </span>
                <CurrencyText
                  amount={(share[id] ?? 0) / 100}
                  className="text-mono-md font-semibold text-light-on-surface shrink-0"
                />
              </li>
            ))}
          </ul>
          <p className="mt-2 px-0.5 text-label-sm text-light-on-surface-muted">
            The amount on the right is each person's share of {formatINR(totalPaise / 100)} spent.
            {kittyPaise > 0 && ` ${formatINR(kittyPaise / 100)} of it came from the kitty.`}
            {partial && " Older expenses are not loaded yet and are not counted."}
          </p>
        </div>
      </BottomSheet>
    </>
  );
}
