import type { Expense, Group, Person, Settlement } from "@/domain/types";

export const GROUP_ID = "g1";

export const PEOPLE: Person[] = [
  { id: "p1", name: "Aarav Mehta", email: "a@x.in", upiId: "aarav@okhdfc" },
  { id: "p2", name: "Isha Rao", email: "i@x.in", upiId: "isha@oksbi" },
  { id: "p3", name: "Kabir Singh", email: "k@x.in", upiId: null },
  { id: "p4", name: "Ghost", email: "", deleted: true },
];

export const GROUP: Group = {
  id: GROUP_ID,
  name: "Goa trip",
  category: "trip",
  memberIds: ["p1", "p2", "p3"],
  kittyEnabled: true,
  kittyHolder: "p1",
};

export function equalExpense(
  id: string,
  title: string,
  amount: number,
  paidBy: string,
  date: string,
  among: string[],
  extra: Partial<Expense> = {}
): Expense {
  const base = Math.floor((amount * 100) / among.length) / 100;
  const splits = among.map((personId, i) => ({
    personId,
    share:
      i === among.length - 1
        ? Math.round((amount - base * (among.length - 1)) * 100) / 100
        : base,
  }));
  return {
    id,
    groupId: GROUP_ID,
    title,
    amount,
    paidBy,
    date,
    category: "food",
    splitMethod: "equal",
    splits,
    createdAt: `${date}T10:00:00.000Z`,
    ...extra,
  };
}

export function settlement(
  id: string,
  from: string,
  to: string,
  amount: number,
  date: string,
  extra: Partial<Settlement> = {}
): Settlement {
  return { id, groupId: GROUP_ID, from, to, amount, date, status: "confirmed", ...extra };
}

/** A small mixed ledger: pending expense, kitty top-up, one confirmed + one pending settlement. */
export function smallLedger(): { expenses: Expense[]; settlements: Settlement[] } {
  const all = ["p1", "p2", "p3"];
  return {
    expenses: [
      equalExpense("e1", "Dinner at Fisherman's Wharf", 3000.5, "p1", "2026-11-03", all),
      equalExpense("e2", "Scooter rental", 1800, "p2", "2026-11-04", all, { category: "transport" }),
      equalExpense("e3", "Beach shack lunch", 950.75, "p3", "2026-12-01", ["p1", "p3"]),
      equalExpense("e4", "Taxi (awaiting approval)", 700, "p2", "2026-12-02", all, { status: "pending" }),
      equalExpense("e5", "Kitty top-up", 1000, "p2", "2026-12-03", ["p1"], { kind: "kitty_topup" }),
      equalExpense("e6", "Old payer", 300, "p4", "2026-12-04", ["p4", "p1"]),
    ],
    settlements: [
      settlement("s1", "p3", "p1", 500, "2026-12-05"),
      settlement("s2", "p2", "p1", 250, "2026-12-06", { status: "pending" }),
    ],
  };
}

const TITLES: [string, number, string][] = [
  ["Breakfast at the cafe", 640, "food"],
  ["Cab to airport", 1250, "transport"],
  ["Groceries for the villa", 2180.4, "groceries"],
  ["Hotel booking", 14500, "stay"],
  ["Movie night", 900, "entertainment"],
  ["Electricity top-up", 420, "utilities"],
];

export function longLedger(n: number): { expenses: Expense[]; settlements: Settlement[] } {
  const all = ["p1", "p2", "p3"];
  const expenses: Expense[] = [];
  for (let i = 0; i < n; i++) {
    const [title, amount, category] = TITLES[i % TITLES.length];
    const day = String((i % 27) + 1).padStart(2, "0");
    const month = i < n / 2 ? "10" : "11";
    expenses.push(
      equalExpense(`x${i}`, `${title} #${i + 1}`, amount + (i % 7), all[i % 3], `2026-${month}-${day}`, all, {
        category: category as Expense["category"],
      })
    );
  }
  return { expenses, settlements: [settlement("s1", "p3", "p1", 500, "2026-11-28")] };
}
