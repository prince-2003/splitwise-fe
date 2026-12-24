import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAppStore } from "@/core/store";
import type { Expense } from "@/core/types";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";

const people = ["Asha", "Bala", "Chitra"].map((name, i) => ({
  id: `u${i + 1}`,
  name,
  email: `${name}@example.com`,
}));
const group = { id: "g1", name: "Goa", category: "trip" as const, memberIds: ["u1", "u2", "u3"] };
const expense = (id: string, paidBy: string, other: string): Expense => ({
  id,
  groupId: "g1",
  title: id,
  amount: 200,
  category: "food",
  paidBy,
  date: "2026-01-01",
  splitMethod: "equal",
  splits: [
    { personId: paidBy, share: 100 },
    { personId: other, share: 100 },
  ],
  createdAt: "2026-01-01T00:00:00Z",
});

function renderPanel(activeNav: "dashboard" | "group") {
  useAppStore.setState({
    currentUser: people[0],
    tokens: {
      g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" },
    },
    activeNav,
    activeGroupId: activeNav === "group" ? "g1" : null,
    simplifyDebts: false,
  });
  render(
    <NetPositionAndSettlementsPanel
      groups={[group]}
      people={people}
      expenses={[expense("mine", "u2", "u1"), expense("theirs", "u3", "u2")]}
      settlements={[]}
      onSettleEdge={() => {}}
    />
  );
}

const rows = () =>
  screen.getByRole("region", { name: "Actionable transfers" }).textContent ?? "";

describe("who sees which settlements", () => {
  it("outside a group lists only payments you make or receive, without the Simplify switch", () => {
    renderPanel("dashboard");
    expect(rows()).toContain("Bala");
    expect(rows()).not.toContain("Chitra");
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("inside a group still lists everyone's and keeps the switch", () => {
    renderPanel("group");
    expect(rows()).toContain("Chitra");
    expect(screen.getByRole("switch")).toBeInTheDocument();
  });
});
