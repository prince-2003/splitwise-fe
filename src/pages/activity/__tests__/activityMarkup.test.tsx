import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/store";
import { ActivityView } from "@/pages/activity/ActivityView";
import type { Expense, Group, Person, Settlement } from "@/domain/types";

// The screen's exact markup in each state, so a refactor cannot change it unnoticed.
vi.mock("@/components/EmptyArt", () => ({ EmptyArt: ({ kind }: { kind: string }) => <i data-art={kind} /> }));

const people: Person[] = ["Asha", "Bala"].map((name, i) => ({ id: `u${i + 1}`, name, email: `${name}@example.com` }));
const groups: Group[] = [{ id: "g1", name: "Goa", category: "trip", memberIds: ["u1", "u2"], owner: "u1" }];
const expense = (id: string, extra: Partial<Expense> = {}): Expense => ({
  id, groupId: "g1", title: id, amount: 90, paidBy: "u2", date: "2026-03-04", category: "food", splitMethod: "exact",
  createdAt: "2026-03-04T10:00:00Z", splits: [{ personId: "u1", share: 45 }, { personId: "u2", share: 45 }], ...extra,
});
const settlement = (id: string, extra: Partial<Settlement> = {}): Settlement => ({
  id, groupId: "g1", from: "u2", to: "u1", amount: 5, date: "2026-03-03", settledAt: "2026-03-03T10:00:00Z", status: "confirmed", ...extra,
});

describe("activity markup", () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    // Dates print differently once the year changes.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T12:00:00"));
    localStorage.clear();
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState({
      currentUser: { id: "u1", name: "Asha", email: "asha@example.com" },
      tokens: { g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" } },
      pendingQueue: [],
    });
  });

  it("feed with reminders, then each filter", () => {
    const { container } = render(
      <ActivityView
        groups={groups}
        people={people}
        expenses={[expense("Dinner"), expense("Waiting", { status: "pending", paidBy: "u1" }), expense("offline_1"), expense("Mine", { splits: [{ personId: "u2", share: 90 }], disputes: [{ by: "u2", reason: "no", createdAt: "2026-03-05" }] })]}
        settlements={[settlement("s1"), settlement("s2", { status: "pending", from: "u1", to: "u2", note: "upi" }), settlement("offline_2")]}
        nudges={[{ id: "n1", groupId: "g1", groupName: "Goa", from: "u2", fromName: "Bala", to: "u1", amount: 4, message: "pls", readAt: null, createdAt: "2026-03-06T00:00:00Z" }]}
        onSettleEdge={() => {}}
        onInspectExpense={() => {}}
      />
    );
    expect(container.innerHTML).toMatchSnapshot();
    for (const name of [/^Expenses$/, /^Settlements$/]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(container.innerHTML).toMatchSnapshot();
    }
  });

  it.each([true, false])("nothing yet (loading: %s)", (isLoading) => {
    const { container } = render(
      <ActivityView groups={groups} people={people} expenses={[]} settlements={[]} isLoading={isLoading} onSettleEdge={() => {}} />
    );
    expect(container.innerHTML).toMatchSnapshot();
  });
});
