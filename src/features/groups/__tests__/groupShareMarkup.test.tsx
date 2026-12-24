import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/store";
import { GroupShareMembersModal } from "@/features/groups/GroupShareMembersModal";

// The sheet's exact markup in each state, so a refactor cannot change it unnoticed.
const data = vi.hoisted(() => {
  const people = ["Asha", "Bala", "Chitra"].map((name, i) => ({ id: `u${i + 1}`, name, email: `${name}@example.com`, claimed: i === 1 }));
  return {
    people,
    groups: [
      { id: "g1", name: "Goa", category: "trip", owner: "u1", memberIds: ["u1", "u2", "u3"], kittyEnabled: true, kittyHolder: "u2" },
      { id: "d1", name: "Asha & Bala", category: "default", owner: "u1", memberIds: ["u1", "u2"], isDirect: true },
    ],
    expenses: [
      { id: "e1", groupId: "g1", title: "t", amount: 90, paidBy: "u1", date: "2026-01-01", category: "food", splitMethod: "exact", createdAt: "2026-01-01", splits: [{ personId: "u1", share: 45 }, { personId: "u2", share: 45 }] },
    ],
  };
});

vi.mock("@/lib/useSplitrData", () => ({
  useAccountKeyReady: () => true,
  useSplitrData: () => ({ groups: data.groups, people: data.people, expenses: data.expenses, settlements: [], groupErrors: {} }),
}));

const markup = () =>
  screen.getByRole("dialog").outerHTML.replace(/(:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_)/g, "ID");
const press = (name: RegExp | string) => fireEvent.click(screen.getAllByRole("button", { name })[0]);

async function open(groupId: string, userId = "u1") {
  const token = { groupSecret: "s", keyRegistered: true, trustedForAccount: true, personId: userId };
  useAppStore.setState({
    currentUser: { id: userId, name: "Asha", email: "asha@example.com" },
    tokens: { g1: token, d1: token },
    fetchInviteLink: async () => "https://splitr.example/?join=abc",
    getInviteExpiry: () => null,
  });
  render(<GroupShareMembersModal groupId={groupId} onClose={() => {}} onAddMember={() => {}} onRecoverMember={() => {}} />);
  await act(async () => {});
}

describe("share and members markup", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("owner: share and members", async () => {
    await open("g1");
    expect(markup()).toMatchSnapshot();
    press(/^Members \(/);
    expect(markup()).toMatchSnapshot();
  });

  it("owner: settings, keeping unsaved edits across tabs", async () => {
    await open("g1");
    press("Settings");
    expect(markup()).toMatchSnapshot();
    fireEvent.change(screen.getByLabelText("Group Name"), { target: { value: "Goa 2" } });
    fireEvent.click(screen.getByRole("switch"));
    expect(markup()).toMatchSnapshot();
    press(/^Members \(/);
    press("Settings");
    expect(screen.getByLabelText("Group Name")).toHaveProperty("value", "Goa 2");
  });

  it("member: settings offer leaving", async () => {
    await open("g1", "u2");
    press("Settings");
    expect(markup()).toMatchSnapshot();
  });

  it("1:1: confirming the conversion", async () => {
    await open("d1");
    press("Add people");
    expect(markup()).toMatchSnapshot();
  });
});
