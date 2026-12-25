import { useState } from "react";
import { balanceBreakdown } from "@/domain/ledger/breakdown";
import { formatINR, formatShortDate } from "@/domain/ledger/format";
import type { DebtEdge, Expense, Group, Person, Settlement } from "@/domain/types";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";

interface HowThisAddsUpProps {
  group: Group;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  currentUserId: string;
  /** The suggested payments for this group, so the sheet can say who and why. */
  plan: DebtEdge[];
}

/** Takes the group balance apart, and says why the suggested payment goes to that person. */
export function HowThisAddsUp({
  group,
  people,
  expenses,
  settlements,
  currentUserId,
  plan,
}: HowThisAddsUpProps) {
  const [open, setOpen] = useState(false);
  const b = balanceBreakdown(group, expenses, settlements, currentUserId);
  if (b.items.length === 0 && b.sent === 0 && b.received === 0) return null;

  const nameOf = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "Former member";
  const rows: [string, number][] = [
    ["Your share of expenses", -b.share],
    ["You paid", b.paid],
    ["You sent", b.sent],
    ["You received", -b.received],
    ...(b.kitty !== 0 ? ([["Held in the kitty", b.kitty]] as [string, number][]) : []),
  ];
  const signed = (n: number) => `${n < 0 ? "−" : "+"} ${formatINR(Math.abs(n))}`;
  const mine = plan.filter((e) => e.from === currentUserId || e.to === currentUserId);
  const card = "bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone";
  const row = "min-h-tap px-3.5 py-2.5 flex items-center justify-between gap-3";

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mt-1 -ml-1 px-1 min-h-tap md:min-h-control-sm inline-flex items-center gap-1 rounded-md text-label-sm font-semibold text-light-on-surface cursor-pointer hover:opacity-80 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <span>How this adds up</span>
        <Icon name="chevron_right" size={16} className="text-light-on-surface-muted" />
      </button>

      <BottomSheet isOpen={open} onClose={() => setOpen(false)} title="How this adds up">
        <div className="px-4 pb-5 space-y-4">
          <dl className={card}>
            {rows.map(([label, value]) => (
              <div key={label} className={row}>
                <dt className="text-body-md text-light-on-surface">{label}</dt>
                <dd className="text-mono-md text-light-on-surface">{signed(value)}</dd>
              </div>
            ))}
            <div className={row}>
              <dt className="text-body-md font-semibold text-light-on-surface">
                {b.balance < 0 ? "You owe" : b.balance > 0 ? "Owed to you" : "Settled up"}
              </dt>
              <dd className="text-mono-md font-semibold text-light-on-surface">
                {formatINR(Math.abs(b.balance))}
              </dd>
            </div>
          </dl>

          {b.pendingSent > 0 && (
            <p className="text-label-sm text-on-amber-tint">
              {formatINR(b.pendingSent)} you sent is waiting for confirmation and is not counted yet.
            </p>
          )}

          {mine.length > 0 && (
            <section className="space-y-1">
              <h3 className="text-label-sm font-semibold text-light-on-surface-muted">Why this person</h3>
              {mine.map((e) => (
                <p key={`${e.from}-${e.to}`} className="text-body-sm text-light-on-surface">
                  {e.from === currentUserId
                    ? `You pay ${nameOf(e.to)} ${formatINR(e.amount)}.`
                    : `${nameOf(e.from)} pays you ${formatINR(e.amount)}.`}
                </p>
              ))}
              <p className="text-label-sm text-light-on-surface-muted">
                Payments are matched to keep their number low, so you may not have split anything with that person.
              </p>
            </section>
          )}

          {b.items.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-label-sm font-semibold text-light-on-surface-muted">Your expenses</h3>
              <ul className={card}>
                {b.items.map(({ expense, impact }) => (
                  <li key={expense.id} className={row}>
                    <span className="min-w-0">
                      <span className="block text-body-sm font-medium text-light-on-surface truncate">{expense.title}</span>
                      <span className="block text-caption text-light-on-surface-muted">
                        {formatShortDate(expense.date)} · {impact < 0 ? "you owe" : "you get back"}
                      </span>
                    </span>
                    <span className="text-mono-sm text-light-on-surface shrink-0">{formatINR(Math.abs(impact))}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
