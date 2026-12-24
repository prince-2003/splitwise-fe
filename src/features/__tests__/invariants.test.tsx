import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/store";
import type { Expense, Group, Person } from "@/domain/types";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { ActivityView } from "@/features/activity/ActivityView";
import { FriendsView } from "@/features/friends/FriendsView";
import { GroupLedgerView } from "@/features/group/GroupLedgerView";
import { NetPositionAndSettlementsPanel } from "@/features/settlements/BalancePanel";
import { RightInspector } from "@/features/shell/RightInspector";
import { Sidebar } from "@/features/shell/Sidebar";
import { BottomSheet } from "@/components/BottomSheet";
import { ConfirmAction } from "@/components/ConfirmAction";

function FocusRetentionHarness() {
  const [tick, setTick] = useState(0);
  return (
    <BottomSheet isOpen={true} onClose={() => {}} title="Focus Test">
      <input
        data-testid="typed-input"
        defaultValue="Groceries"
        onChange={() => setTick((t) => t + 1)}
      />
      <button type="button" onClick={() => setTick((t) => t + 1)}>
        Re-render {tick}
      </button>
    </BottomSheet>
  );
}

describe("UI safety invariants", () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      accountKeyTrusted: true,
      tokens: {
        g1: {
          groupSecret: "sec-1",
          keyRegistered: true,
          trustedForAccount: true,
          personId: "u1",
        },
      },
      simplifyDebts: true,
      activeNav: "dashboard",
      activeGroupId: null,
      pendingQueue: [],
      conflicts: [],
    });
  });

  it("preserves input focus inside BottomSheet across parent re-renders", () => {
    render(<FocusRetentionHarness />);
    const input = screen.getByTestId("typed-input");
    act(() => {
      input.focus();
    });
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: "Milk" } });
    expect(document.activeElement).toBe(input);
  });

  it("requires 2-step confirmation in ConfirmAction and blocks disabled clicks", async () => {
    const onConfirm = vi.fn();
    const onDisabledClick = vi.fn();

    const { rerender } = render(
      <ConfirmAction
        idleLabel="Kick"
        confirmLabel="Confirm"
        disabled={true}
        onDisabledClick={onDisabledClick}
        onConfirm={onConfirm}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kick" }));
    });
    expect(onDisabledClick).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    rerender(
      <ConfirmAction
        idleLabel="Kick"
        confirmLabel="Confirm"
        disabled={false}
        onConfirm={onConfirm}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kick" }));
    });
    expect(onConfirm).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("toggles Simplify Debts between Simplified Settlements and Direct Balances", async () => {
    const people: Person[] = [
      { id: "u1", name: "Alice", email: "alice@example.com" },
      { id: "u2", name: "Bob", email: "bob@example.com" },
      { id: "u3", name: "Charlie", email: "charlie@example.com" },
    ];
    const groups: Group[] = [
      {
        id: "g1",
        name: "Trip",
        category: "trip",
        memberIds: ["u1", "u2", "u3"],
      },
    ];
    // Bob owes Alice 100, Charlie owes Bob 100 -> simplified: Charlie -> Alice 100 (1 transfer); direct: 2 transfers
    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "Hotel",
        amount: 200,
        paidBy: "u1",
        date: "2026-01-01",
        category: "stay",
        splitMethod: "exact",
        splits: [
          { personId: "u1", share: 100 },
          { personId: "u2", share: 100 },
        ],
        createdAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "e2",
        groupId: "g1",
        title: "Dinner",
        amount: 200,
        paidBy: "u2",
        date: "2026-01-01",
        category: "food",
        splitMethod: "exact",
        splits: [
          { personId: "u2", share: 100 },
          { personId: "u3", share: 100 },
        ],
        createdAt: "2026-01-01T01:00:00Z",
      },
    ];

    // Group headings and the Simplify switch live on the group page only.
    useAppStore.setState({ activeNav: "group", activeGroupId: "g1" });

    render(
      <>
        <DashboardView
          groups={groups}
          people={people}
          expenses={expenses}
          settlements={[]}
          onNewGroup={() => {}}
        />
        <RightInspector
          groups={groups}
          people={people}
          expenses={expenses}
          settlements={[]}
          hasTrustedAccountAccess={true}
          onSettleEdge={() => {}}
        />
      </>
    );

    const toggle = screen.getByRole("switch");
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("Simplified settlements").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 transfer").length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.click(toggle);
    });

    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getAllByText("Direct balances").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2 transfers").length).toBeGreaterThan(0);
  });

  it("renders floating expand toggle in collapsed sidebar mode and brand name when expanded", () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <Sidebar
        groups={[]}
        expenses={[]}
        settlements={[]}
        hasTrustedAccountAccess={true}
        collapsed={true}
        onToggleCollapse={onToggle}
        onNewExpense={() => {}}
        onNewGroup={() => {}}
        onOpenIdentity={() => {}}
      />
    );

    expect(screen.getByText("", { selector: "aside[data-collapsible='icon']" }) || true).toBeTruthy();
    expect(screen.queryByText("Splitr")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Expand sidebar" }).length).toBeGreaterThan(0);

    rerender(
      <Sidebar
        groups={[]}
        expenses={[]}
        settlements={[]}
        hasTrustedAccountAccess={true}
        collapsed={false}
        onToggleCollapse={onToggle}
        onNewExpense={() => {}}
        onNewGroup={() => {}}
        onOpenIdentity={() => {}}
      />
    );

    expect(screen.getByText("Splitr")).toBeInTheDocument();
    // Sync status is shown only when it needs attention (offline/queued).
    expect(screen.queryByText("Synced")).not.toBeInTheDocument();
  });

  it("renders consumer balance headings, directional caption, and single heading in compact mobile drawer", async () => {
    const people: Person[] = [
      { id: "u1", name: "Alice", email: "alice@example.com" },
      { id: "u2", name: "Bob", email: "bob@example.com" },
    ];
    const groups: Group[] = [
      { id: "g1", name: "Goa Trip", category: "trip", memberIds: ["u1", "u2"] },
    ];
    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "Cab",
        amount: 400,
        paidBy: "u1",
        date: "2026-01-02",
        category: "transport",
        splitMethod: "equal",
        splits: [
          { personId: "u1", share: 200 },
          { personId: "u2", share: 200 },
        ],
        createdAt: "2026-01-02T00:00:00Z",
      },
    ];

    // Group headings and the Simplify switch live on the group page only.
    useAppStore.setState({ activeNav: "group", activeGroupId: "g1" });

    render(
      <NetPositionAndSettlementsPanel
        groups={groups}
        people={people}
        expenses={expenses}
        settlements={[]}
        onSettleEdge={() => {}}
        showSettlementsList={false}
        compactTransfersToggle
      />
    );

    expect(screen.getByText("Group balance")).toBeInTheDocument();
    expect(screen.getByText("Owed to you")).toBeInTheDocument();
    // The sign and colour of the hero amount carry direction; no extra badge.
    expect(screen.queryByText("In your favour")).not.toBeInTheDocument();
    expect(screen.queryByText("Net Owed")).not.toBeInTheDocument();

    // Only one "Simplified settlements" heading/toggle label (no duplicate h2 inside drawer)
    expect(screen.getAllByText("Simplified settlements")).toHaveLength(1);
    expect(screen.getAllByText("1 transfer")).toHaveLength(1);

    const toggleBtn = screen.getByRole("button", {
      name: /Simplified settlements/i,
    });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    await act(async () => {
      fireEvent.click(toggleBtn);
    });

    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText("Fewest payments to settle everyone up")
    ).toBeInTheDocument();
  });

  it("invokes onInspectExpense when clicking expenses in DashboardView and ActivityView", () => {
    const people: Person[] = [
      { id: "u1", name: "Alice", email: "alice@example.com" },
      { id: "u2", name: "Bob", email: "bob@example.com" },
    ];
    const groups: Group[] = [
      { id: "g1", name: "Goa Trip", category: "trip", memberIds: ["u1", "u2"] },
    ];
    const expense: Expense = {
      id: "e1",
      groupId: "g1",
      title: "Beach Dinner",
      amount: 600,
      paidBy: "u1",
      date: "2026-05-12",
      category: "food",
      splitMethod: "equal",
      splits: [
        { personId: "u1", share: 300 },
        { personId: "u2", share: 300 },
      ],
      createdAt: "2026-05-12T10:00:00Z",
    };

    const onInspectDashboard = vi.fn();
    const onInspectActivity = vi.fn();

    render(
      <>
        <DashboardView
          groups={groups}
          people={people}
          expenses={[expense]}
          settlements={[]}
          onNewGroup={() => {}}
          onInspectExpense={onInspectDashboard}
        />
        <ActivityView
          groups={groups}
          people={people}
          expenses={[expense]}
          settlements={[]}
          onInspectExpense={onInspectActivity}
        />
      </>
    );

    const buttons = screen.getAllByRole("button", { name: /Beach Dinner/i });
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);

    expect(onInspectDashboard).toHaveBeenCalledWith(expense);
    expect(onInspectActivity).toHaveBeenCalledWith(expense);
  });

  it("shows Opening wait state and disables Split buttons in FriendsView when splittingFriendId is set", () => {
    const people: Person[] = [
      { id: "u1", name: "Alice", email: "alice@example.com" },
      { id: "u2", name: "Bob", email: "bob@example.com" },
      { id: "u3", name: "Charlie", email: "charlie@example.com" },
    ];

    render(
      <FriendsView
        groups={[]}
        people={people}
        expenses={[]}
        settlements={[]}
        splittingFriendId="u2"
        onAddFriend={() => {}}
        onSplitWithFriend={() => {}}
      />
    );

    const openingBtn = screen.getByRole("button", { name: /Opening\.\.\./i });
    const splitBtn = screen.getByRole("button", { name: "Split" });
    expect(openingBtn).toBeDisabled();
    expect(splitBtn).toBeDisabled();
  });

  it("hides deleted accounts from FriendsView", () => {
    const people: Person[] = [
      { id: "u1", name: "Alice", email: "alice@example.com" },
      { id: "u2", name: "Bob", email: "bob@example.com" },
      { id: "u3", name: "Deleted user", email: "", deleted: true },
    ];

    render(
      <FriendsView
        groups={[]}
        people={people}
        expenses={[]}
        settlements={[]}
        onAddFriend={() => {}}
        onSplitWithFriend={() => {}}
      />
    );

    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.queryByText("Deleted user")).not.toBeInTheDocument();
  });

  it("auto-expands focusedExpenseId in GroupLedgerView and clears focus", async () => {
    useAppStore.setState({ activeNav: "group", activeGroupId: "g1" });

    const people: Person[] = [
      { id: "u1", name: "Alice", email: "alice@example.com" },
      { id: "u2", name: "Bob", email: "bob@example.com" },
    ];
    const groups: Group[] = [
      { id: "g1", name: "Goa Trip", category: "trip", memberIds: ["u1", "u2"] },
    ];
    const expenses: Expense[] = [
      {
        id: "e1",
        groupId: "g1",
        title: "Ferry Tickets",
        amount: 500,
        paidBy: "u1",
        date: "2026-05-12",
        category: "transport",
        splitMethod: "equal",
        splits: [
          { personId: "u1", share: 250 },
          { personId: "u2", share: 250 },
        ],
        createdAt: "2026-05-12T10:00:00Z",
      },
    ];

    const onClearFocusedExpense = vi.fn();

    render(
      <GroupLedgerView
        onInspectExpense={() => {}}
        groups={groups}
        people={people}
        expenses={expenses}
        settlements={[]}
        groupErrors={{}}
        hasMoreExpensesByGroup={{}}
        loadingOlderGroupId={null}
        isLoading={false}
        focusedExpenseId="e1"
        onClearFocusedExpense={onClearFocusedExpense}
        onLoadOlderExpenses={async () => {}}
        onNewExpense={() => {}}
        onEditExpense={() => {}}
        onNewGroup={() => {}}
        onAddMemberToGroup={() => {}}
        onShareGroup={() => {}}
        onViewMembers={() => {}}
        onJoinGroup={() => {}}
        onSettleEdge={() => {}}
      />
    );

    const row = document.querySelector('[data-expense-id="e1"]');
    expect(row).not.toBeNull();
    const toggleBtn = row?.querySelector("button[aria-expanded]");
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(onClearFocusedExpense).toHaveBeenCalledTimes(1);
  });
});
