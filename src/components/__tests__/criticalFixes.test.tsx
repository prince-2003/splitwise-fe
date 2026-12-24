import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/store";
import { ApprovalBanners } from "@/features/devices/ApprovalBanners";
import { BottomSheet } from "@/components/BottomSheet";
import { ConfirmAction } from "@/components/ConfirmAction";

describe("critical fixes", () => {
  beforeEach(() => {
    queryClient.clear();
    vi.restoreAllMocks();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Ananya", email: "ananya@example.com" },
      accountKeyTrusted: true,
      tokens: {},
      pendingQueue: [],
      conflicts: [],
      toasts: [],
      isOnline: true,
      pendingApprovalRequest: null,
      approvalStatus: null,
    });
  });

  it("only approves a new device after the approver types the code shown on it", async () => {
    const respond = vi.fn(
      async (_id: string, _action: "approve" | "deny", code?: string) => {
        if (code !== "482913") {
          throw new Error(
            "Incorrect code. Enter the 6-digit code shown on the new device."
          );
        }
      }
    );
    useAppStore.setState({ respondIncomingApproval: respond });

    render(
      <QueryClientProvider client={queryClient}>
        <ApprovalBanners
          groups={[]}
          hasTrustedAccountAccess={true}
          hideOutgoing
          incomingApprovals={[
            {
              _id: "req1",
              deviceLabel: "Your iPhone · Safari",
              createdAt: new Date().toISOString(),
            },
          ]}
        />
      </QueryClientProvider>
    );

    const approve = screen.getByRole("button", { name: /Approve/i });
    expect(approve).toBeDisabled();

    const input = screen.getByLabelText(/6-digit code shown on the new device/i);
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(input).toHaveAttribute("maxlength", "6");
    expect(input).toHaveAttribute("autocomplete", "one-time-code");

    fireEvent.change(input, { target: { value: "48291" } });
    expect(approve).toBeDisabled();

    // Wrong code: the server rejects it and the error is shown inline
    fireEvent.change(input, { target: { value: "111111" } });
    expect(approve).toBeEnabled();
    await act(async () => {
      fireEvent.click(approve);
    });
    expect(respond).toHaveBeenLastCalledWith("req1", "approve", "111111");
    expect(screen.getByText(/Incorrect code/i)).toBeInTheDocument();

    // Right code (non-digits stripped) is sent to the server for verification
    fireEvent.change(input, { target: { value: "482 913" } });
    expect(screen.queryByText(/Incorrect code/i)).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(approve);
    });
    expect(respond).toHaveBeenLastCalledWith("req1", "approve", "482913");

    // Deny stays one tap and sends no code
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Deny/i }));
    });
    expect(respond).toHaveBeenLastCalledWith("req1", "deny", undefined);
  });

  it("ConfirmAction keeps focus on the control and Escape cancels only the confirm step", () => {
    const onClose = vi.fn();
    render(
      <BottomSheet isOpen={true} onClose={onClose} title="Expense">
        <ConfirmAction idleLabel="Delete" onConfirm={vi.fn()} />
      </BottomSheet>
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = screen.getByRole("button", { name: "Confirm" });
    expect(document.activeElement).toBe(confirm);

    fireEvent.keyDown(confirm, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    const idle = screen.getByRole("button", { name: "Delete" });
    expect(document.activeElement).toBe(idle);
  });

  it("Escape closes only the topmost of two stacked sheets", () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    render(
      <>
        <BottomSheet isOpen={true} onClose={closeOuter} title="Share">
          <button type="button">outer</button>
        </BottomSheet>
        <BottomSheet isOpen={true} onClose={closeInner} title="Recover">
          <button type="button">inner</button>
        </BottomSheet>
      </>
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(closeInner).toHaveBeenCalledTimes(1);
    expect(closeOuter).not.toHaveBeenCalled();
  });
});
