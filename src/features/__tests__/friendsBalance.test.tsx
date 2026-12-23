import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAppStore } from "@/core/store";
import type { Expense } from "@/core/types";
import { FriendsView } from "@/features/friends/FriendsView";

const people = ["Asha", "Bala"].map((name, i) => ({
  id: `u${i + 1}`,
  name,
  email: `${name}@example.com`,
}));
const expense = (id: string, share: number, status: Expense["status"]): Expense => ({
  id,
  groupId: "g1",
  title: id,
  amount: share * 2,
  paidBy: "u2",
  date: "2026-01-01",
  category: "food",
  splitMethod: "equal",
  status,
  splits: [
    { personId: "u1", share },
    { personId: "u2", share },
  ],
  createdAt: "2026-01-01T00:00:00Z",
});

describe("friend balance in the list", () => {
  // Group and friend detail screens count only confirmed expenses; the list must agree.
  it("leaves out expenses that are pending or rejected", () => {
    useAppStore.setState({
      currentUser: people[0],
      tokens: {
        g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" },
      },
    });
    render(
      <FriendsView
        groups={[{ id: "g1", name: "Goa", category: "trip", memberIds: ["u1", "u2"] }]}
        people={people}
        expenses={[
          expense("ok", 100, "active"),
          expense("waiting", 40, "pending"),
          expense("no", 7, "rejected"),
        ]}
        settlements={[]}
        onAddFriend={() => {}}
        onSplitWithFriend={() => {}}
      />
    );
    const list = screen.getByRole("region", { name: "Friends list" }).textContent;
    expect(list).toContain("₹100");
    expect(list).not.toContain("147");
  });
});
