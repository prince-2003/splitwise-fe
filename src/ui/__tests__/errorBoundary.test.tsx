import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { clearRecentLogs, getRecentLogs } from "@/lib/logger";

function Boom(): never {
  throw new Error("kaboom token=supersecretvalue");
}

describe("ErrorBoundary diagnostics", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs the crash with component stack and copies redacted diagnostics", async () => {
    clearRecentLogs();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );

    const entry = getRecentLogs().find((e) => e.message === "Unhandled render error");
    expect(entry).toBeDefined();
    expect(JSON.stringify(entry?.context)).toContain("componentStack");

    fireEvent.click(screen.getByRole("button", { name: /copy diagnostics/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain("Unhandled render error");
    expect(copied).not.toContain("supersecretvalue");
    expect(await screen.findByText(/diagnostics copied/i)).toBeInTheDocument();
  });
});
