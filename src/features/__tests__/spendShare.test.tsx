import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Expense } from "@/domain/types";
import { SpendShare } from "@/features/group/groupLedger/SpendShare";

const people = ["Asha", "Bala", "Chitra"].map((name, i) => ({
  id: `u${i + 1}`,
  name,
  email: `${name}@example.com`,
}));
const expense = (over: Partial<Expense> & Pick<Expense, "id" | "amount" | "splits">): Expense => ({
  groupId: "g1",
  title: over.id,
  paidBy: "u1",
  date: "2026-01-01",
  category: "food",
  splitMethod: "exact",
  createdAt: "2026-01-01T00:00:00Z",
  ...over,
});

describe("personal share of group spending", () => {
  it("shows your share and lists what everyone's share and payments are", () => {
    render(
      <SpendShare
        currentUserId="u2"
        people={people}
        memberIds={["u1", "u2", "u3"]}
        expenses={[
          expense({ id: "a", amount: 900, splits: [{ personId: "u1", share: 600 }, { personId: "u2", share: 300 }] }),
          // Moving money into the kitty is not spending.
          expense({ id: "top", amount: 500, kind: "kitty_topup", splits: [{ personId: "u2", share: 500 }] }),
          expense({ id: "no", amount: 100, status: "pending", splits: [{ personId: "u2", share: 100 }] }),
        ]}
      />
    );
    const open = screen.getByRole("button", { name: /your share/i });
    expect(open).toHaveTextContent("₹300");
    fireEvent.click(open);
    const rows = within(screen.getByRole("dialog")).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Asha.*Paid ₹900.*₹600/),
      expect.stringMatching(/You.*Paid ₹0.*₹300/),
      expect.stringMatching(/Chitra.*Paid ₹0.*₹0/),
    ]);
  });
});
