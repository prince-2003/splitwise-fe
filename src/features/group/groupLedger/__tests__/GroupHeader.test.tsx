import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/core/store";
import type { Group } from "@/core/types";
import { GroupHeader } from "@/features/group/groupLedger/GroupHeader";
import type { LedgerExporter } from "@/features/group/groupLedger/useLedgerExport";

const group: Group = {
  id: "g1",
  name: "Goa trip",
  category: "trip",
  memberIds: ["u1", "u2"],
};

const exporter = (): LedgerExporter => ({
  exportingCsv: false,
  exportingPdf: false,
  handleExportCsv: vi.fn(async () => {}),
  handleExportPdf: vi.fn(async () => {}),
  prewarmPdf: vi.fn(),
  discardPrewarmedPdf: vi.fn(),
});

function renderHeader(props: {
  hasWriteAccess: boolean;
  isDirectGroup?: boolean;
  onGroupSettings?: (id: string) => void;
  exporter?: LedgerExporter;
}) {
  return render(
    <GroupHeader
      activeGroup={group}
      totalSpend={100}
      hasWriteAccess={props.hasWriteAccess}
      isDirectGroup={props.isDirectGroup ?? false}
      exporter={props.exporter ?? exporter()}
      onShareGroup={() => {}}
      onGroupSettings={props.onGroupSettings}
    />
  );
}

describe("GroupHeader overflow sheet", () => {
  beforeEach(() => {
    useAppStore.setState({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      simplifyDebts: true,
    });
  });

  it("lists one Export row that opens the export menu, plus settings, for the owner", async () => {
    const ex = exporter();
    const onSettings = vi.fn();
    renderHeader({ hasWriteAccess: true, onGroupSettings: onSettings, exporter: ex });
    fireEvent.click(screen.getByRole("button", { name: "More group options" }));
    expect(screen.getByText("PDF statement or spreadsheet")).toBeTruthy();
    expect(screen.queryByText("Spreadsheet (CSV)")).toBeNull();
    fireEvent.click(screen.getByText("Export"));
    expect(await screen.findByText("Spreadsheet (CSV)")).toBeTruthy();
    expect(ex.prewarmPdf).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Spreadsheet (CSV)"));
    await waitFor(() => expect(ex.handleExportCsv).toHaveBeenCalled());
  });

  it("shows Group settings only when settings are allowed", () => {
    const { unmount } = renderHeader({ hasWriteAccess: true, onGroupSettings: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "More group options" }));
    expect(screen.getAllByText("Group settings").length).toBeGreaterThan(0);
    unmount();

    renderHeader({ hasWriteAccess: true });
    fireEvent.click(screen.getByRole("button", { name: "More group options" }));
    expect(screen.getByText("Export")).toBeTruthy();
    expect(screen.queryByText("Group settings")).toBeNull();
  });

  it("read-only viewers get only the Simplify switch in the menu", () => {
    renderHeader({ hasWriteAccess: false, onGroupSettings: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "More group options" }));
    expect(screen.getByRole("switch", { name: /Simplify debts/i })).toBeTruthy();
    expect(screen.queryByText("Export")).toBeNull();
    expect(screen.queryByText("Group settings")).toBeNull();
  });
});

describe("GroupHeader balance", () => {
  it.each([
    [-250, "You owe ₹250"],
    [120, "Owed to you ₹120"],
    [0, "You're settled up"],
  ])("says where you stand (%s)", (myBalance, text) => {
    const { container } = render(
      <GroupHeader
        activeGroup={group}
        totalSpend={100}
        myBalance={myBalance}
        hasWriteAccess
        isDirectGroup={false}
        exporter={exporter()}
        onShareGroup={() => {}}
      />
    );
    expect(container.textContent?.replace(/\.00/g, "")).toContain(text);
  });
});
