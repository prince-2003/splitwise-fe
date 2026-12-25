import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { balanceBreakdown } from "@/domain/ledger/breakdown";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";
import { FriendDetailModal } from "@/pages/friends/FriendDetailModal";
import { RightInspector } from "@/app/shell/RightInspector";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

vi.mock("@/lib/useSplitrData", () => ({
  useSplitrData: () => ({ groups: [], people: [], expenses: [], settlements: [] }),
}));

const group = { id: "g1", name: "Goa", category: "trip", memberIds: ["me", "asha", "ravi"] } as Group;
const people = [
  { id: "me", name: "Meena" },
  { id: "asha", name: "Asha" },
  { id: "ravi", name: "Ravi" },
] as Person[];
const expense = (id: string, title: string, paidBy: string, splits: [string, number][], extra = {}) =>
  ({
    id,
    groupId: "g1",
    title,
    amount: splits.reduce((s, [, v]) => s + v, 0),
    paidBy,
    date: "2026-12-01",
    category: "other",
    splitMethod: "exact",
    splits: splits.map(([personId, share]) => ({ personId, share })),
    createdAt: "2026-12-01T10:00:00Z",
    ...extra,
  }) as Expense;
const expenses = [
  expense("e1", "Hotel", "asha", [["me", 800], ["asha", 800]]),
  expense("e2", "Cab", "me", [["me", 100], ["asha", 100], ["ravi", 100]]),
  expense("e3", "Lunch", "ravi", [["asha", 50], ["ravi", 50]]),
  expense("e4", "Rejected", "asha", [["me", 999]], { status: "rejected" }),
];
const payment = (id: string, from: string, to: string, amount: number, status: string) =>
  ({ id, groupId: "g1", from, to, amount, date: "2026-12-02", status }) as Settlement;
// Owes 800 + 100 share, paid 300, sent 100 (another 40 is still waiting).
const settlements = [
  payment("s1", "me", "asha", 100, "confirmed"),
  payment("s2", "me", "asha", 40, "pending"),
];

const signIn = () =>
  useAppStore.setState({
    currentUser: { id: "me", name: "Meena", email: "m@example.com" },
    tokens: { g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "me" } },
    activeNav: "group",
    activeGroupId: "g1",
    pendingQueue: [],
    toasts: [],
  });

describe("how this adds up", () => {
  beforeEach(signIn);

  it("the parts add up to the balance, and so do the expenses", () => {
    const b = balanceBreakdown(group, expenses, settlements, "me");
    expect(b).toMatchObject({ share: 900, paid: 300, sent: 100, received: 0, kitty: 0, pendingSent: 40, balance: -500 });
    expect(b.items.map((i) => [i.expense.title, i.impact])).toEqual([["Hotel", -800], ["Cab", 200]]);
  });

  it("opens from the group balance and says who the app asks you to pay", () => {
    render(
      <NetPositionAndSettlementsPanel
        groups={[group]}
        people={people}
        expenses={expenses}
        settlements={settlements}
        onSettleEdge={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "How this adds up" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("Your share of expenses")).toBeInTheDocument();
    expect(within(sheet).getByText("Hotel")).toBeInTheDocument();
    expect(within(sheet).queryByText("Lunch")).not.toBeInTheDocument();
    expect(sheet.textContent).toMatch(/₹40(\.00)? you sent is waiting for confirmation/);
    expect(sheet.textContent).toMatch(/You pay Asha/);
  });
});

describe("expenses between you two", () => {
  beforeEach(() => {
    signIn();
    useAppStore.setState({ activeNav: "friends", activeGroupId: null });
  });

  const check = () => {
    const region = screen.getByRole("region", { name: "Expenses between you two" });
    // Hotel: Asha paid, your share. Cab: you paid, Asha's share. Lunch had nothing between you.
    expect(region.textContent).toMatch(/Hotel.*Asha paid, your share.*₹800/);
    expect(region.textContent).toMatch(/Cab.*You paid, Asha's share.*₹100/);
    expect(region.textContent).not.toMatch(/Lunch|Rejected/);
    expect(within(region).queryByRole("button", { name: /Settle/ })).not.toBeInTheDocument();
  };

  it("lists them on the friend page", () => {
    render(
      <FriendDetailModal
        friend={people[1]}
        groups={[group]}
        expenses={expenses}
        settlements={settlements}
        onClose={vi.fn()}
        onSettleEdge={vi.fn()}
        onOpenGroup={vi.fn()}
        onInspectExpense={vi.fn()}
        onSplitWithFriend={vi.fn()}
      />
    );
    check();
  });

  it("lists them in the desktop side panel too", () => {
    render(
      <RightInspector
        groups={[group]}
        people={people}
        expenses={expenses}
        settlements={settlements}
        selectedFriend={people[1]}
        hasTrustedAccountAccess
        onSettleEdge={vi.fn()}
      />
    );
    check();
  });
});
