import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Expense, Group, PaymentNudge, Settlement } from "@/domain/types";
import { mapRawNudge } from "@/lib/ledger/mappers";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { ActivityView } from "@/pages/activity/ActivityView";
import { useAppStore } from "@/store";
import { clearRemindersSettledBy } from "@/store/helpers";

const people = [
  { id: "u1", name: "Alice Rao", email: "" },
  { id: "u2", name: "Bob Sen", email: "" },
];
const group: Group = { id: "g1", name: "Trip", category: "trip", memberIds: ["u1", "u2"], owner: "u1" };
const expense: Expense = {
  id: "e1", groupId: "g1", title: "Hotel", amount: 300, paidBy: "u2", date: "2026-12-01", category: "stay",
  splitMethod: "exact", splits: [{ personId: "u1", share: 300 }], createdAt: "2026-12-01",
};
const rawNotice = {
  _id: "n1", kind: "expense_edited" as const, expenseId: "e1", expenseTitle: "Hotel", group: "g1",
  from: { _id: "u1", name: "Alice Rao" }, to: "u2", amount: 300, createdAt: "2026-12-02T10:00:00Z",
};
const notice = mapRawNudge(rawNotice);
const reminder: PaymentNudge = {
  id: "r1", groupId: "g1", from: "u1", to: "u2", amount: 50, readAt: null, createdAt: "2026-12-02T09:00:00Z",
};
const markNudgeRead = vi.fn(async () => {});
const onInspectExpense = vi.fn();
const original = useAppStore.getState();

function show(over: Partial<React.ComponentProps<typeof ActivityView>>) {
  useAppStore.setState({
    currentUser: people[1],
    tokens: { g1: { personId: "u2", groupSecret: "", keyRegistered: true } },
    markNudgeRead,
  } as never);
  return render(
    <ActivityView
      groups={[group]} people={people} expenses={[]} settlements={[]} onInspectExpense={onInspectExpense} {...over}
    />
  );
}
afterEach(() => {
  useAppStore.setState(original, true);
  queryClient.clear();
});

it("change notices sit apart from payment reminders and open the expense", () => {
  const deleted = { ...notice, id: "n2", kind: "expense_deleted" as const, expenseId: "gone", expenseTitle: "Cab" };
  const undone = { ...reminder, id: "n3", kind: "payment_voided" as const, fromName: "Alice Rao", amount: 75 };
  show({ expenses: [expense], nudges: [notice, deleted, undone, reminder] });
  const notices = screen.getByRole("region", { name: "Updates" });
  expect(notices.textContent).toMatch(/Alice changed Hotel/);
  expect(notices.textContent).toMatch(/Alice deleted Cab/);
  expect(notices.textContent).toMatch(/Alice undid one of your payments.*₹75/);
  expect(screen.getByRole("region", { name: "Payment reminders" }).textContent).not.toMatch(/₹300/);
  expect(within(notices).getAllByRole("button", { name: /^View/ })).toHaveLength(1);
  fireEvent.click(within(notices).getByRole("button", { name: "View Hotel" }));
  expect(onInspectExpense).toHaveBeenCalledWith(expense);
  expect(markNudgeRead).toHaveBeenCalledWith("n1");
  fireEvent.click(within(notices).getByRole("button", { name: "Dismiss all" }));
  expect(markNudgeRead).toHaveBeenCalledWith("n3");
});

it("change notices are not cleared by settling up", () => {
  queryClient.setQueryData(queryKeys.userNudges("u2"), [
    rawNotice,
    { _id: "r1", group: "g1", from: "u1", to: "u2", amount: 50, createdAt: "2026-12-02" },
  ]);
  const markRead = vi.fn(async () => {});
  clearRemindersSettledBy("u2", "g1", "u1", markRead);
  expect(markRead.mock.calls).toEqual([["r1"]]);
});

it("offers no undo in an archived group, where the server refuses it", () => {
  const paid: Settlement = { id: "s1", groupId: "g1", from: "u2", to: "u1", amount: 20, date: "2026-12-01" };
  const live = show({ settlements: [paid] });
  expect(screen.getByRole("button", { name: /^Undo payment/ })).toBeTruthy();
  live.unmount();
  show({ settlements: [paid], groups: [{ ...group, archivedAt: "2026-12-02" }] });
  expect(screen.queryByRole("button", { name: /^Undo payment/ })).toBeNull();
});
