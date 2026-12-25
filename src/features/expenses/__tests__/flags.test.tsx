import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Expense } from "@/domain/types";
import { ExpenseDetailModal } from "@/features/expenses/ExpenseDetailModal";
import { useAppStore } from "@/store";

const people = [
  { id: "u1", name: "Alice Rao", email: "" },
  { id: "u3", name: "Carol Das", email: "" },
  { id: "u4", name: "Dev Shah", email: "" },
];
vi.mock("@/lib/useSplitrData", () => ({
  useSharedSplitrData: () => ({
    groups: [{ id: "g1", name: "Trip", category: "trip", memberIds: ["u1", "u3"], owner: "u1" }],
    people,
  }),
}));

const original = useAppStore.getState();
afterEach(() => {
  cleanup();
  useAppStore.setState(original, true);
});

/** Alice added it, Carol flagged it. */
const flagged: Expense = {
  id: "e1",
  groupId: "g1",
  title: "Hotel",
  amount: 300,
  paidBy: "u1",
  date: "2026-12-01",
  category: "stay",
  splitMethod: "exact",
  splits: [{ personId: "u3", share: 300 }],
  disputes: [{ by: "u3", byName: "Carol", reason: "Wrong", createdAt: "2026-12-02" }],
  createdAt: "2026-12-01",
};
const openAs = (i: number, expense = flagged) => {
  useAppStore.setState({
    currentUser: people[i],
    tokens: { g1: { personId: people[i].id, groupSecret: "", keyRegistered: true } },
  } as never);
  return render(<ExpenseDetailModal expense={expense} onClose={vi.fn()} onEdit={vi.fn()} onOpenInGroup={vi.fn()} />);
};

it("only the person who raised a flag can clear it", () => {
  const creator = openAs(0);
  expect(screen.queryByRole("button", { name: /Clear my flag|Resolve/ })).toBeNull();
  expect(screen.getByText(/Only the person who flagged it can clear it/)).toBeTruthy();
  creator.unmount();
  openAs(1);
  expect(screen.getByRole("button", { name: "Clear my flag" })).toBeTruthy();
});

/** Dev left the group after flagging it. */
const byDev = { by: "u4", byName: "Dev", reason: "Too much", createdAt: "2026-12-02" };

it("lets whoever added the expense clear flags of people who left", async () => {
  const clearExpenseDispute = vi.fn(async () => {});
  useAppStore.setState({ clearExpenseDispute });
  openAs(0, { ...flagged, disputes: [byDev] });
  expect(screen.queryByText(/Only the person who flagged it can clear it/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear flag" }));
  await waitFor(() => expect(clearExpenseDispute).toHaveBeenCalledWith("g1", "e1"));
});

it("does not offer that to someone who did not add the expense", () => {
  openAs(1, { ...flagged, disputes: [byDev] });
  expect(screen.queryByRole("button", { name: /Clear/ })).toBeNull();
});

it("says which flag stays when only some of them can be cleared", () => {
  openAs(0, { ...flagged, disputes: [byDev, flagged.disputes![0]] });
  expect(screen.getByRole("button", { name: "Clear flag" })).toBeTruthy();
  expect(screen.getByText(/You can clear flags from people who have left/)).toBeTruthy();
});
