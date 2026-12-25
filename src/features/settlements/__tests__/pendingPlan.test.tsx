import { render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildGroupStatement } from "@/domain/statement/statementModel";
import { useReminderDebts } from "@/pages/activity/useReminderDebts";
import { FriendDetailModal } from "@/pages/friends/FriendDetailModal";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

vi.mock("@/lib/useSplitrData", () => ({
  useSplitrData: () => ({ groups: [], people: [], expenses: [], settlements: [] }),
}));

const group = { id: "g1", name: "Rajasthan", category: "trip", memberIds: ["a", "t", "d", "v"] } as Group;
const people = [
  { id: "a", name: "Ankit" },
  { id: "t", name: "Tanishk" },
  { id: "d", name: "Dharjinder" },
  { id: "v", name: "Divyam" },
] as Person[];
const expense = (id: string, paidBy: string, amount: number, splits: [string, number][]) =>
  ({
    id,
    groupId: "g1",
    title: id,
    amount,
    paidBy,
    date: "2026-12-01",
    category: "other",
    splitMethod: "exact",
    splits: splits.map(([personId, share]) => ({ personId, share })),
    createdAt: "2026-12-01T10:00:00Z",
  }) as Expense;

// Tanishk is owed 300 and Dharjinder 100; Divyam owes 350 and Ankit 50.
const expenses = [
  expense("e1", "t", 300, [["v", 300]]),
  expense("e2", "d", 100, [["v", 50], ["a", 50]]),
];
// Ankit's simplified payment is 50 to Dharjinder, but they have already sent 50 to Tanishk.
const settlements = [
  { id: "s1", groupId: "g1", from: "a", to: "t", amount: 50, date: "2026-12-02", status: "pending" },
] as Settlement[];

const panel = () =>
  render(
    <NetPositionAndSettlementsPanel
      groups={[group]}
      people={people}
      expenses={expenses}
      settlements={settlements}
      onSettleEdge={vi.fn()}
    />
  );

describe("a pending payment counts as sent when suggesting payments", () => {
  beforeEach(() => {
    useAppStore.setState({
      currentUser: { id: "a", name: "Ankit", email: "a@example.com" },
      tokens: { g1: { groupSecret: "s", keyRegistered: true, personId: "a" } },
      activeNav: "group",
      activeGroupId: "g1",
      simplifyDebts: true,
      pendingQueue: [],
      toasts: [],
    });
  });

  it("does not ask the payer to pay someone else", () => {
    panel();
    const container = screen.getByRole("region", { name: "Actionable transfers" });
    expect(screen.queryByRole("button", { name: /Settle up/i })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/You\s*→/);
    // Other people's payments are still listed on the group page.
    expect(container.textContent).toMatch(/Divyam\s*→/);
  });

  it("does not call the payer settled on their own dashboard", () => {
    useAppStore.setState({ activeNav: "dashboard", activeGroupId: null });
    panel();
    expect(screen.getByText("Waiting for confirmation")).toBeInTheDocument();
    expect(screen.queryByText("All settled up")).not.toBeInTheDocument();
    // The balance itself is unchanged until the receiver confirms.
    expect(screen.getByText("You owe")).toBeInTheDocument();
  });

  it("same with Simplify off", () => {
    useAppStore.setState({ simplifyDebts: false });
    panel();
    expect(screen.queryByRole("button", { name: /Settle up/i })).not.toBeInTheDocument();
  });

  it("friend page offers no second payment", () => {
    render(
      <FriendDetailModal
        friend={people[2]}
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
    expect(screen.queryByRole("button", { name: /^Settle$/ })).not.toBeInTheDocument();
    expect(screen.getByText("Waiting for confirmation")).toBeInTheDocument();
  });

  it("an older reminder shows nothing to pay, because a payment is waiting", () => {
    const { result } = renderHook(() =>
      useReminderDebts({
        currentUserId: "a",
        nudges: [{ id: "n1", groupId: "g1", from: "d", to: "a", amount: 50, createdAt: "2026-12-01T11:00:00Z", readAt: null }],
        groupById: () => group,
        accessibleGroupIds: new Set(["g1"]),
        expenses,
        settlements,
      })
    );
    expect(result.current.currentDebtByNudge.get("n1")).toBe(0);
    expect(result.current.awaitingNudgeIds.has("n1")).toBe(true);
  });

  it("the PDF statement lists no payment for them", () => {
    const model = buildGroupStatement({ group, people, expenses, settlements });
    expect(model.transfers.map((x) => x.from)).not.toContain("a");
  });
});
