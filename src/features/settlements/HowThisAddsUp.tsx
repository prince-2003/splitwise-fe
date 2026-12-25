import { useState } from "react";
import { balanceBreakdown } from "@/domain/ledger/breakdown";
import { formatINR, formatShortDate } from "@/domain/ledger/format";
import type { DebtEdge, Expense, Group, Person, Settlement } from "@/domain/types";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { CategoryAvatar, Icon } from "@/components/Icon";

const FIRST = 3;

interface HowThisAddsUpProps {
  group: Group;
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  currentUserId: string;
  /** The suggested payments for this group, so the sheet can say who and why. */
  plan: DebtEdge[];
  canPay: (edge: DebtEdge) => boolean;
  onPay: (edge: DebtEdge) => void;
}

/** The answer first (what you owe, and a button to pay it), then how it was worked out. */
export function HowThisAddsUp({
  group,
  people,
  expenses,
  settlements,
  currentUserId,
  plan,
  canPay,
  onPay,
}: HowThisAddsUpProps) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const b = balanceBreakdown(group, expenses, settlements, currentUserId);
  if (b.items.length === 0 && b.sent === 0 && b.received === 0) return null;

  const nameOf = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "Former member";
  const owed = b.balance > 0;
  const label = owed ? "Owed to you" : b.balance < 0 ? "You owe" : "Settled up";
  const tone = owed ? "text-light-success" : "text-light-error";

  // Read as a sum towards the answer: what you owe starts from your share, what you are owed from what you paid.
  const share: [string, number] = ["Your share of spending", -b.share];
  const paid: [string, number] = ["You paid", b.paid];
  const rest: [string, number][] = [
    ["You sent", b.sent],
    ["You received", -b.received],
    ["Held in the kitty", b.kitty],
  ];
  const rows = [...(owed ? [paid, share] : [share, paid]), ...rest]
    .map(([name, value]) => [name, owed ? value : -value] as const)
    .filter(([, value]) => value !== 0);

  const mine = plan.filter((e) => e.from === currentUserId || e.to === currentUserId);
  const only = mine.length === 1 ? nameOf(mine[0].from === currentUserId ? mine[0].to : mine[0].from) : "";
  const card = "bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone";
  const row = "min-h-tap px-3.5 py-2.5 flex items-center justify-between gap-3";
  const heading = "text-label-sm font-semibold text-light-on-surface-muted";

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mt-3 w-full min-h-tap-lg md:min-h-tap border-t border-warm-stone flex items-center justify-between gap-2 text-label-lg font-semibold text-light-on-surface cursor-pointer hover:opacity-80 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <span>See the breakdown</span>
        <Icon name="chevron_right" size={18} className="text-light-on-surface-muted" />
      </button>

      <BottomSheet isOpen={open} onClose={() => setOpen(false)} title="Your balance">
        <div className="px-4 py-4 space-y-4">
          <div className="text-center space-y-2">
            {b.balance === 0 ? (
              <p className="text-title-md font-semibold text-light-on-surface">All settled up</p>
            ) : (
              <p>
                <span className="block text-label-sm text-light-on-surface-muted">{label}</span>
                <span className={`block text-mono-xl font-bold ${tone}`}>{formatINR(Math.abs(b.balance))}</span>
              </p>
            )}
            {mine.map((e) =>
              e.from === currentUserId && canPay(e) ? (
                <Button
                  key={e.to}
                  variant="primary"
                  className="w-full min-h-tap-lg"
                  onClick={() => {
                    setOpen(false);
                    onPay(e);
                  }}
                >
                  Pay {nameOf(e.to)} {formatINR(e.amount)}
                </Button>
              ) : (
                <p key={`${e.from}-${e.to}`} className="text-body-sm text-light-on-surface">
                  {e.from === currentUserId
                    ? `You pay ${nameOf(e.to)} ${formatINR(e.amount)}.`
                    : `${nameOf(e.from)} pays you ${formatINR(e.amount)}.`}
                </p>
              ),
            )}
            {b.pendingSent > 0 && (
              <p className="text-label-sm text-on-amber-tint">
                {formatINR(b.pendingSent)} you sent is waiting for confirmation and is not counted yet.
              </p>
            )}
            {mine.length > 0 && (
              <p className="text-label-sm text-light-on-surface-muted">
                {only ? `${only} may not be on your expenses.` : "These people may not be on your expenses."} Matching
                payments this way means fewer of them.
              </p>
            )}
          </div>

          <section className="space-y-2">
            <h3 className={heading}>How it adds up</h3>
            <dl className={card}>
              {rows.map(([name, value], i) => (
                <div key={name} className={row}>
                  <dt className="text-body-md text-light-on-surface">{name}</dt>
                  <dd className="text-mono-md text-light-on-surface">
                    {value < 0 ? "− " : i > 0 ? "+ " : ""}
                    {formatINR(Math.abs(value))}
                  </dd>
                </div>
              ))}
              <div className={row}>
                <dt className="text-body-md font-semibold text-light-on-surface">{label}</dt>
                <dd className="text-mono-md font-semibold text-light-on-surface">{formatINR(Math.abs(b.balance))}</dd>
              </div>
            </dl>
          </section>

          {b.items.length > 0 && (
            <section className="space-y-2">
              <h3 className={heading}>Your expenses</h3>
              <ul className={card}>
                {(all ? b.items : b.items.slice(0, FIRST)).map(({ expense, impact }) => (
                  <li key={expense.id} className="px-3 py-2.5 flex items-center gap-2.5">
                    <CategoryAvatar category={expense.category} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-sm font-semibold text-light-on-surface truncate">
                        {expense.title}
                      </span>
                      <span className="block text-caption text-light-on-surface-muted truncate">
                        {formatShortDate(expense.date)} ·{" "}
                        {expense.paidBy === currentUserId ? "You paid" : `${nameOf(expense.paidBy)} paid`}
                      </span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block text-mono-sm text-light-on-surface">{formatINR(Math.abs(impact))}</span>
                      <span className={`block text-caption ${impact < 0 ? "text-light-error" : "text-light-success"}`}>
                        {impact < 0 ? "you owe" : "you get back"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              {!all && b.items.length > FIRST && (
                <Button variant="ghost" size="sm" onClick={() => setAll(true)} className="w-full">
                  Show all {b.items.length}
                </Button>
              )}
            </section>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
