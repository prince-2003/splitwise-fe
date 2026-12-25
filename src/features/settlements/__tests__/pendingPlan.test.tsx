import { render, renderHook, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildGroupStatement } from "@/domain/statement/statementModel";
import { useReminderDebts } from "@/pages/activity/useReminderDebts";
import { FriendDetailModal } from "@/pages/friends/FriendDetailModal";
import { FriendsView } from "@/pages/friends/FriendsView";
import { RightInspector } from "@/app/shell/RightInspector";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

vi.mock("@/lib/useSplitrData", () => ({
  useSharedSplitrData: () => ({ groups: [], people: [], expenses: [], settlements: [] }),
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

  it("keeps the payment button on the same row as the details under the amount", () => {
    useAppStore.setState({ currentUser: { id: "v", name: "Divyam", email: "v@example.com" }, activeNav: "dashboard",
      tokens: { g1: { groupSecret: "s", keyRegistered: true, personId: "v" } } });
    render(
      <NetPositionAndSettlementsPanel groups={[group]} people={people} expenses={expenses} onSettleEdge={vi.fn()}
        settlements={[]} />
    );
    for (const button of screen.getAllByRole("button", { name: "Settle up" })) {
      expect(button.parentElement!.parentElement).toHaveTextContent("Rajasthan");
      expect(button.parentElement!.parentElement).not.toHaveTextContent("→");
    }
  });

  it("shows what you already sent beside the names", () => {
    useAppStore.setState({ activeNav: "dashboard" });
    useAppStore.setState({ currentUser: { id: "v", name: "Divyam", email: "v@example.com" },
      tokens: { g1: { groupSecret: "s", keyRegistered: true, personId: "v" } } });
    render(
      <NetPositionAndSettlementsPanel groups={[group]} people={people} expenses={expenses} onSettleEdge={vi.fn()}
        settlements={[{ id: "s3", groupId: "g1", from: "v", to: "t", amount: 10, date: "2026-12-02", status: "pending" } as Settlement]} />
    );
    const list = screen.getByRole("region", { name: "Actionable transfers" });
    const note = within(list).getByText(/₹10(\.00)? sent/);
    expect(note.closest("p")).toHaveTextContent("→");
  });

  it("lists your own payment first, and puts a payment you are waiting on below the list", () => {
    useAppStore.setState({ currentUser: { id: "v", name: "Divyam", email: "v@example.com" },
      tokens: { g1: { groupSecret: "s", keyRegistered: true, personId: "v" } } });
    const view = render(
      <NetPositionAndSettlementsPanel groups={[group]} people={people} expenses={expenses} onSettleEdge={vi.fn()}
        settlements={[{ id: "s2", groupId: "g1", from: "v", to: "t", amount: 10, date: "2026-12-02", status: "pending" } as Settlement]} />
    );
    const list = screen.getByRole("region", { name: "Actionable transfers" });
    expect(list.textContent!.match(/(You|Ankit|Divyam|Dharjinder|Tanishk)\s*→/)![1]).toBe("You");
    const waiting = screen.getByRole("region", { name: "Payments awaiting confirmation" });
    expect(list.compareDocumentPosition(waiting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    view.unmount();
  });

  it("does not call the payer settled on their own dashboard", () => {
    useAppStore.setState({ activeNav: "dashboard", activeGroupId: null });
    panel();
    expect(screen.getByText("Waiting for confirmation")).toBeInTheDocument();
    expect(screen.queryByText("All settled up")).not.toBeInTheDocument();
    // The balance itself is unchanged until the receiver confirms.
    expect(screen.getByText("You owe")).toBeInTheDocument();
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
    expect(screen.getAllByText("Waiting for confirmation")).toHaveLength(2);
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

describe("one payment plan on every screen", () => {
  // Divyam owes Ankit 300 and Ankit owes Tanishk 300: Ankit is settled overall.
  const chain = [expense("c1", "a", 300, [["v", 300]]), expense("c2", "t", 300, [["a", 300]])];
  const signIn = (extra = {}) =>
    useAppStore.setState({
      currentUser: { id: "a", name: "Ankit", email: "a@example.com" },
      tokens: { g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "a" } },
      activeNav: "group",
      activeGroupId: "g1",
      pendingQueue: [],
      toasts: [],
      ...extra,
    });
  const friends = (e: Expense[], s: Settlement[]) =>
    render(
      <FriendsView
        groups={[group]}
        people={people}
        expenses={e}
        settlements={s}
        onAddFriend={vi.fn()}
      />
    );
  const sidePanel = (friend: Person, s: Settlement[]) =>
    render(
      <RightInspector
        groups={[group]}
        people={people}
        expenses={expenses}
        settlements={s}
        selectedFriend={friend}
        hasTrustedAccountAccess
        onSettleEdge={vi.fn()}
      />
    );

  beforeEach(() => signIn({ activeNav: "friends", activeGroupId: null }));

  it("has no Simplify switch", () => {
    signIn();
    panel();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("friends list shows nothing for someone settled overall", () => {
    friends(chain, []);
    expect(screen.getAllByText("Settled up")).toHaveLength(3);
  });

  it("friends list does not ask again for a payment that is waiting", () => {
    friends(expenses, settlements);
    expect(screen.queryByText(/You owe/)).not.toBeInTheDocument();
    expect(screen.getByText("Waiting for confirmation")).toBeInTheDocument();
  });

  it("desktop side panel offers no second payment", () => {
    sidePanel(people[2], settlements);
    expect(screen.queryByRole("button", { name: "Settle" })).not.toBeInTheDocument();
    // The headline and the group row both say so; neither claims it is settled.
    expect(screen.getAllByText("Waiting for confirmation")).toHaveLength(2);
    expect(screen.queryByText(/^Settled/)).not.toBeInTheDocument();
  });

  it("desktop side panel still offers a payment that is really due", () => {
    sidePanel(people[2], []);
    expect(screen.getByRole("button", { name: "Settle" })).toBeInTheDocument();
  });
});
