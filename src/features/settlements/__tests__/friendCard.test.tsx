import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FriendsView } from "@/pages/friends/FriendsView";
import { useAppStore } from "@/store";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

it("is one row that opens the friend: amount, direction and pending note, no buttons", () => {
  const onSelectFriend = vi.fn();
  useAppStore.setState({
    currentUser: { id: "me", name: "Meena", email: "m@example.com" },
    tokens: { g1: { groupSecret: "s", keyRegistered: true, personId: "me" } },
  });
  render(
    <FriendsView
      groups={[{ id: "g1", name: "Goa", category: "trip", memberIds: ["me", "asha"] } as Group]}
      people={[{ id: "me", name: "Meena" }, { id: "asha", name: "Asha" }] as Person[]}
      expenses={[{ id: "e1", groupId: "g1", title: "Cab", amount: 200, paidBy: "asha", date: "2026-12-01",
        category: "transport", splitMethod: "equal", createdAt: "2026-12-01T10:00:00Z",
        splits: [{ personId: "me", share: 100 }, { personId: "asha", share: 100 }] } as Expense]}
      settlements={[{ id: "s1", groupId: "g1", from: "me", to: "asha", amount: 40, date: "2026-12-02", status: "pending" } as Settlement]}
      onAddFriend={vi.fn()}
      onSelectFriend={onSelectFriend}
    />
  );
  expect(screen.getByRole("button", { name: /Asha/ })).toHaveTextContent("₹60");
  expect(screen.getByText("You owe")).toBeInTheDocument();
  expect(screen.getByText(/₹40 sent/)).toBeInTheDocument();
  expect(screen.getAllByRole("button")).toHaveLength(2); // "Add friend" and the row
  fireEvent.click(screen.getByRole("button", { name: /Asha/ }));
  expect(onSelectFriend).toHaveBeenCalled();
});
