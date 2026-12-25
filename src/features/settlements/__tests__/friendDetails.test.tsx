import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FriendDetailModal } from "@/pages/friends/FriendDetailModal";
import { RightInspector } from "@/app/shell/RightInspector";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

const group = { id: "g1", name: "Goa", category: "trip", memberIds: ["me", "asha"] } as Group;
const asha = { id: "asha", name: "Asha" } as Person;
const people = [{ id: "me", name: "Meena" } as Person, asha];
// Asha owes Meena 100, and says they have paid 40 of it.
const expenses = [
  {
    id: "e1", groupId: "g1", title: "Cab", amount: 200, paidBy: "me", date: "2026-12-01",
    category: "transport", splitMethod: "equal", createdAt: "2026-12-01T10:00:00Z",
    splits: [{ personId: "me", share: 100 }, { personId: "asha", share: 100 }],
  },
] as Expense[];
const settlements = [
  { id: "s1", groupId: "g1", from: "asha", to: "me", amount: 40, date: "2026-12-02", status: "pending" },
] as Settlement[];

const data = { groups: [group], expenses, settlements };
const phone = () =>
  render(
    <FriendDetailModal friend={asha} {...data} onClose={vi.fn()} onSettleEdge={vi.fn()}
      onOpenGroup={vi.fn()} onInspectExpense={vi.fn()} onSplitWithFriend={vi.fn()} />
  );
const desktop = () =>
  render(
    <RightInspector {...data} people={people} selectedFriend={asha} hasTrustedAccountAccess
      onSettleEdge={vi.fn()} />
  );

describe("a friend's details are the same on phone and desktop", () => {
  beforeEach(() => {
    useAppStore.setState({
      currentUser: { id: "me", name: "Meena", email: "meena@example.com" },
      tokens: { g1: { groupSecret: "s", keyRegistered: true, personId: "me" } },
      activeNav: "friends",
      pendingQueue: [],
      sentNudgeCooldowns: {},
    });
  });
  afterEach(cleanup);

  it("on desktop: an expense between you two opens it", () => {
    const onInspectExpense = vi.fn();
    render(
      <RightInspector {...data} people={people} selectedFriend={asha} hasTrustedAccountAccess
        onSettleEdge={vi.fn()} onInspectExpense={onInspectExpense} />
    );
    fireEvent.click(screen.getByRole("button", { name: /Cab/ }));
    expect(onInspectExpense).toHaveBeenCalledWith(expenses[0]);
  });

  it.each([["phone", phone], ["desktop", desktop]])("on %s: remind, and confirm what they paid", (_, show) => {
    show();
    expect(screen.getByRole("button", { name: "Remind" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Payments awaiting confirmation" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Balances by group" })).toHaveTextContent("Goa");
  });
});
