import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { kittyFillPct } from "@/domain/ledger/kitty";
import { useJustSynced } from "@/lib/useJustSynced";
import { SettlementStatusBadge } from "@/features/settlements/PendingSettlements";
import type { Expense, Settlement } from "@/domain/types";
import { ToastStack } from "@/components/ToastStack";
import { useAppStore } from "@/store";

const exp = (amount: number, extra: Partial<Expense>) =>
  ({ amount, splits: [], ...extra }) as Expense;

describe("kitty fill level", () => {
  it("is what is left of everything put in", () => {
    expect(kittyFillPct([exp(1000, { kind: "kitty_topup" }), exp(250, { source: "kitty" })])).toBe(75);
  });
  it("is empty with no top-ups, and never below empty when overspent", () => {
    expect(kittyFillPct([])).toBe(0);
    expect(kittyFillPct([exp(100, { kind: "kitty_topup" }), exp(300, { source: "kitty" })])).toBe(0);
  });
});

describe("Synced confirmation", () => {
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    vi.useFakeTimers();
    return renderHook((p) => useJustSynced(p.syncing, p.pending, p.conflicts), {
      initialProps: { syncing: false, pending: 0, conflicts: 0 },
    });
  };

  it("shows for two seconds after the queue drains", () => {
    const { result, rerender } = setup();
    expect(result.current).toBe(false);
    rerender({ syncing: true, pending: 2, conflicts: 0 });
    rerender({ syncing: false, pending: 0, conflicts: 0 });
    expect(result.current).toBe(true);
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current).toBe(false);
  });

  it("stays quiet when something is still queued or ended in a conflict", () => {
    const { result, rerender } = setup();
    rerender({ syncing: true, pending: 2, conflicts: 0 });
    rerender({ syncing: false, pending: 1, conflicts: 0 });
    expect(result.current).toBe(false);
    rerender({ syncing: true, pending: 1, conflicts: 0 });
    rerender({ syncing: false, pending: 0, conflicts: 1 });
    expect(result.current).toBe(false);
  });
});

describe("Confirmed tag", () => {
  const stl = (status: Settlement["status"]) => ({ status }) as Settlement;

  it("appears when a pending payment is confirmed on screen, not for old confirmed ones", () => {
    const { rerender, unmount } = render(<SettlementStatusBadge settlement={stl("pending")} />);
    rerender(<SettlementStatusBadge settlement={stl("confirmed")} />);
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    unmount();
    render(<SettlementStatusBadge settlement={stl("confirmed")} />);
    expect(screen.queryByText("Confirmed")).not.toBeInTheDocument();
  });
});

describe("toast stack", () => {
  it("only the newest toast can be reached; the ones behind come forward as it goes", () => {
    useAppStore.setState({
      toasts: [
        { id: "1", message: "Older", type: "success" },
        { id: "2", message: "Newer", type: "success" },
      ],
    });
    render(<ToastStack />);
    const dismiss = (m: string) => screen.getByRole("button", { name: `Dismiss notification: ${m}` });
    expect(dismiss("Older").closest("[inert]")).not.toBeNull();
    expect(dismiss("Newer").closest("[inert]")).toBeNull();
    act(() => useAppStore.getState().dismissToast("2"));
    expect(dismiss("Older").closest("[inert]")).toBeNull();
  });
});
