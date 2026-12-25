import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { balanceBreakdown } from "@/domain/ledger/breakdown";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";
import { FriendDetailModal } from "@/pages/friends/FriendDetailModal";
import { RightInspector } from "@/app/shell/RightInspector";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

vi.mock("@/lib/useSplitrData", () => ({
  useSharedSplitrData: () => ({ groups: [], people: [], expenses: [], settlements: [] }),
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

  const panel = (list = expenses, onSettleEdge = vi.fn()) => {
    render(
      <NetPositionAndSettlementsPanel
        groups={[group]}
        people={people}
        expenses={list}
        settlements={settlements}
        onSettleEdge={onSettleEdge}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "See the breakdown" }));
    return screen.getByRole("dialog", { name: "Your balance" });
  };

  it("leads with the amount and a button that pays it", () => {
    const onSettleEdge = vi.fn();
    const sheet = panel(expenses, onSettleEdge);
    expect(sheet.textContent).toMatch(/You owe₹500.*Pay Asha ₹460.*How it adds up/);
    expect(sheet.textContent).toMatch(/₹40(\.00)? you sent is waiting for confirmation/);
    fireEvent.click(within(sheet).getByRole("button", { name: "Pay Asha ₹460" }));
    expect(onSettleEdge).toHaveBeenCalledWith({ from: "me", to: "asha", amount: 460 }, "g1");
  });

  it("adds up to the amount without zero lines", () => {
    const sheet = panel();
    expect(sheet.textContent).toMatch(/Your share of spending₹900You paid− ₹300You sent− ₹100You owe₹500/);
    expect(sheet.textContent).not.toMatch(/You received|kitty/);
  });

  it("shows who paid each expense and shortens a long list", () => {
    const more = ["Fuel", "Snacks"].map((t, i) => expense(`x${i}`, t, "asha", [["me", 10]]));
    const sheet = panel([...expenses, ...more]);
    expect(sheet.textContent).toMatch(/Hotel.*Asha paid.*₹800.*you owe/);
    expect(within(sheet).queryByText("Snacks")).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Show all 4" }));
    expect(within(sheet).getByText("Snacks")).toBeInTheDocument();
    expect(within(sheet).queryByText("Lunch")).not.toBeInTheDocument();
  });

  it("turns the sum round for the person who is owed, with nothing to pay", () => {
    useAppStore.setState({
      currentUser: { id: "asha", name: "Asha", email: "a@example.com" },
      tokens: { g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "asha" } },
    });
    const sheet = panel();
    expect(sheet.textContent).toMatch(/Owed to you₹550.*Meena pays you/);
    expect(sheet.textContent).toMatch(/You paid₹1,600Your share of spending− ₹950You received− ₹100Owed to you₹550/);
    expect(within(sheet).queryByRole("button", { name: /^Pay / })).not.toBeInTheDocument();
  });
});

describe("expenses between you two", () => {
  beforeEach(() => {
    signIn();
    useAppStore.setState({ activeNav: "friends", activeGroupId: null });
  });

  const check = () => {
    const region = screen.getByRole("region", { name: "Between you and Asha" });
    // Hotel: Asha paid, your share. Cab: you paid, Asha's share. Lunch had nothing between you.
    expect(region.textContent).toMatch(/Hotel.*Asha paid.*₹800your share/);
    expect(region.textContent).toMatch(/Cab.*You paid.*₹100Asha's share/);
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
    // The waiting payment has its own card, with Cancel; the group row does not repeat it.
    expect(screen.getByRole("dialog").textContent).not.toMatch(/pending confirmation/);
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
