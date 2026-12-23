import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/core/apiClient";
import { useAppStore } from "@/core/store";
import { IncomingApprovalCard } from "@/features/banners/IncomingApprovalCard";

const devices = [
  { kid: "kid-old", label: "Old laptop", lastUsedAt: "2026-01-05T10:00:00.000Z" },
  { kid: "kid-tab", label: "Tablet", lastUsedAt: null },
];
const limitError = (list = devices) =>
  new ApiError(409, "You already have 5 devices.", { code: "DEVICE_LIMIT_REACHED", devices: list });

async function approveWith(respond: ReturnType<typeof vi.fn>) {
  useAppStore.setState({ respondIncomingApproval: respond as never });
  render(
    <IncomingApprovalCard req={{ _id: "req1", deviceLabel: "New phone", createdAt: new Date().toISOString() }} />
  );
  fireEvent.change(screen.getByLabelText(/6-digit code/i), { target: { value: "123456" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  });
}

describe("choosing a device to remove when approving", () => {
  beforeEach(() => useAppStore.setState({ toasts: [], isOnline: true }));

  it("opens only when the server asks, with the least recently used device chosen", async () => {
    const respond = vi.fn().mockRejectedValueOnce(limitError()).mockResolvedValue(undefined);
    await approveWith(respond);
    expect(respond).toHaveBeenLastCalledWith("req1", "approve", "123456");

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Old laptop/ })).toBeChecked();
    expect(screen.getByText(/Last used 05 Jan/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Tablet/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove and approve" }));
    });
    expect(respond).toHaveBeenLastCalledWith("req1", "approve", "123456", "kid-tab");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("cancel sends nothing and leaves the request open", async () => {
    const respond = vi.fn().mockRejectedValueOnce(limitError());
    await approveWith(respond);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(respond).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
  });

  it("shows the new list when the chosen device is already gone, and other errors on the card", async () => {
    const respond = vi
      .fn()
      .mockRejectedValueOnce(limitError())
      .mockRejectedValueOnce(limitError([devices[1]]))
      .mockRejectedValueOnce(new Error("That item could not be found."));
    await approveWith(respond);
    const confirm = () =>
      act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Remove and approve" }));
      });
    await confirm();
    expect(screen.queryByRole("radio", { name: /Old laptop/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Tablet/ })).toBeChecked();
    await confirm();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText(/could not be found/)).toBeInTheDocument();
  });
});
