import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/store";
import { ExpenseFormModal } from "@/features/expenses/ExpenseFormModal";

// The sheet's exact markup in each state, so a refactor cannot change it unnoticed.
const mockData = vi.hoisted(() => ({
  groups: [
    { id: "g1", name: "Goa", category: "trip", memberIds: ["u1", "u2", "u3"], kittyEnabled: true, kittyHolder: "u1" },
  ],
  people: ["Asha", "Bala", "Chitra"].map((name, i) => ({ id: `u${i + 1}`, name, email: `${name}@example.com` })),
}));

vi.mock("@/lib/useSplitrData", () => ({
  useAccountKeyReady: () => true,
  useSplitrData: () => ({ groups: mockData.groups, people: mockData.people, expenses: [], settlements: [], groupErrors: {} }),
}));

const press = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
const amount = () =>
  fireEvent.change(screen.getByLabelText(/Amount \(INR\)/i), { target: { value: "90" } });

describe("expense form markup", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-06T12:00:00"));
    useAppStore.setState({
      currentUser: { id: "u1", name: "Asha", email: "asha@example.com" },
      accountKeyTrusted: true,
      tokens: { g1: { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: "u1" } },
      activeGroupId: "g1",
    });
    render(<ExpenseFormModal isOpen onClose={() => {}} />);
  });
  afterEach(() => vi.useRealTimers());

  // useId values depend on how many components rendered before, so blank them.
  const markup = () =>
    screen.getByRole("dialog").outerHTML.replace(/(:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_)/g, "ID");

  it("empty", () => expect(markup()).toMatchSnapshot());

  it.each(["Equal", "Exact", "Percent", "Shares"])("%s split", (tab) => {
    amount();
    press(tab);
    expect(markup()).toMatchSnapshot();
  });

  it("category, note and repeat open", () => {
    amount();
    press(/Other/);
    press("Add note");
    press(/Repeat monthly/);
    expect(markup()).toMatchSnapshot();
  });

  it("kitty top up, another payer and an error", () => {
    press("Top up Kitty");
    fireEvent.submit(screen.getByRole("button", { name: "Add expense" }).closest("form")!);
    expect(markup()).toMatchSnapshot();
  });

  it("asking before discarding", () => {
    amount();
    press("Cancel");
    expect(markup()).toMatchSnapshot();
  });
});
