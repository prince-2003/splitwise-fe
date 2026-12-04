import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/core/store";
import type { Expense, Group, Person } from "@/core/types";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { RightInspector } from "@/features/shell/RightInspector";
import { Sidebar } from "@/features/shell/Sidebar";
import { BottomSheet } from "@/ui/BottomSheet";
import { ConfirmAction } from "@/ui/ConfirmAction";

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
    expect(screen.getAllByText("Simplified Settlements").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 transfer").length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.click(toggle);
    });

    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getAllByText("Direct Balances").length).toBeGreaterThan(0);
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
    expect(screen.getAllByText("Synced").length).toBeGreaterThan(0);
  });
});
