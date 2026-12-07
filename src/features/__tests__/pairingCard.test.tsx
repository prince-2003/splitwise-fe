import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/core/apiClient";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk } from "@/core/deviceAuth";
import { useAppStore } from "@/core/store";
import { AccountPairingCard } from "@/features/devices/AccountPairingCard";

describe("AccountPairingCard", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await clearAllDeviceKeys();
    await exportAccountPublicKeyJwk();
    useAppStore.setState({
      currentUser: { id: "u1", name: "Ananya", email: "ananya@example.com" },
      accountKeyTrusted: true,
      accountPairingCache: null,
      toasts: [],
      isOnline: true,
    });
  });

  it("never mints a sign-in link until asked, and cancels it on hide and on leaving the screen", async () => {
    const createSpy = vi
      .spyOn(api, "createAccountLink")
      .mockResolvedValueOnce({ accountLinkToken: "tok_1" })
      .mockResolvedValueOnce({ accountLinkToken: "tok_2" });
    const cancelSpy = vi
      .spyOn(api, "cancelAccountLinks")
      .mockResolvedValue({ cancelled: 1 });

    const { unmount } = render(<AccountPairingCard />);

    // Nothing is created or shown just by opening Devices & Security
    expect(createSpy).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Account pairing link")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Show QR code/i }));
    await waitFor(() =>
      expect(
        (screen.getByLabelText("Account pairing link") as HTMLInputElement).value
      ).toContain("accountLink=tok_1")
    );

    // Hiding cancels the live link on the server
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /Hide QR and cancel link/i })
      );
    });
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Account pairing link")).not.toBeInTheDocument();

    // Show again, then leave the screen -> the live link is cancelled too
    fireEvent.click(screen.getByRole("button", { name: /Show QR code/i }));
    await waitFor(() =>
      expect(
        (screen.getByLabelText("Account pairing link") as HTMLInputElement).value
      ).toContain("accountLink=tok_2")
    );
    await act(async () => {
      unmount();
    });
    expect(cancelSpy).toHaveBeenCalledTimes(2);
  });
});
