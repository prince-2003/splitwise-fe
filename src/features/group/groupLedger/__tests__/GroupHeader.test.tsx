import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/core/store";
import type { Group } from "@/core/types";
import { GroupHeader } from "../GroupHeader";
import type { LedgerExporter } from "../useLedgerExport";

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

  it("lists exports and settings for the owner of a regular group", () => {
    const ex = exporter();
    const onSettings = vi.fn();
    renderHeader({ hasWriteAccess: true, onGroupSettings: onSettings, exporter: ex });
    fireEvent.click(screen.getByRole("button", { name: "More group options" }));
    expect(ex.prewarmPdf).toHaveBeenCalled();
    expect(screen.getByText("PDF statement")).toBeTruthy();
    expect(screen.getByText("Spreadsheet (CSV)")).toBeTruthy();
    fireEvent.click(screen.getByText("Spreadsheet (CSV)"));
    expect(ex.handleExportCsv).toHaveBeenCalled();
  });

  it("shows Group settings only when settings are allowed", () => {
    const { unmount } = renderHeader({ hasWriteAccess: true, onGroupSettings: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "More group options" }));
    expect(screen.getAllByText("Group settings").length).toBeGreaterThan(0);
    unmount();

    renderHeader({ hasWriteAccess: true });
    fireEvent.click(screen.getByRole("button", { name: "More group options" }));
    expect(screen.getByText("PDF statement")).toBeTruthy();
    expect(screen.queryByText("Group settings")).toBeNull();
  });

  it("hides the menu button when there is nothing to show", () => {
    renderHeader({ hasWriteAccess: false, onGroupSettings: vi.fn() });
    expect(screen.queryByRole("button", { name: "More group options" })).toBeNull();
  });
});
