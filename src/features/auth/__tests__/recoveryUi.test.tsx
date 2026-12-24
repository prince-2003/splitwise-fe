import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/store";
import type { Group } from "@/domain/types";
import { DashboardView } from "@/pages/dashboard/DashboardView";
import { DevicesVaultView } from "@/pages/devices/DevicesVaultView";
import { DeviceVerifyView } from "@/features/auth/DeviceVerifyView";
import { WelcomeEntryView } from "@/features/auth/WelcomeEntryView";
import * as accountRecovery from "@/lib/accountRecovery";

describe("Multi-Passkey & Backup Recovery Codes UI invariants", () => {
  beforeEach(async () => {
    localStorage.clear();
    queryClient.clear();
    await clearAllDeviceKeys();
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
      pendingQueue: [],
      conflicts: [],
      simplifyDebts: true,
      activeNav: "dashboard",
      activeGroupId: null,
      isOnline: true,
      toasts: [],
      pendingApprovalRequest: null,
      approvalStatus: null,
    });
    vi.restoreAllMocks();
    vi.spyOn(api, "getRecoveryEmail").mockResolvedValue({ maskedEmail: null, addedAt: null });
  });

  it("hides Passkeys and Recovery Codes and makes zero API calls on untrusted devices", () => {
    const listPasskeysSpy = vi.spyOn(api, "listPasskeys");
    const statusSpy = vi.spyOn(api, "getRecoveryCodesStatus");

    render(
      <DevicesVaultView
        hasTrustedAccountAccess={false}
        devices={[]}
        loading={false}
      />
    );

    expect(
      screen.getByText(
        /Confirm this device from one of your other signed-in devices/i
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Passkeys/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Backup Codes/i)).not.toBeInTheDocument();
    expect(listPasskeysSpy).not.toHaveBeenCalled();
    expect(statusSpy).not.toHaveBeenCalled();
  });

  it("asks to check passkeys and backup codes after a device is removed", async () => {
    vi.spyOn(api, "listPasskeys").mockResolvedValue({ count: 0, max: 10, passkeys: [] });
    const revokeAccountDevice = vi.fn(async () => {});
    useAppStore.setState({ revokeAccountDevice });
    render(
      <DevicesVaultView
        hasTrustedAccountAccess
        devices={[{ kid: "dev1", label: "Old phone", addedAt: "2026-12-01" }]}
        loading={false}
      />
    );
    const prompt = /can still sign in with a passkey or backup code/;
    expect(screen.queryByText(prompt)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove Old phone" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(prompt)).toBeInTheDocument();
    expect(revokeAccountDevice).toHaveBeenCalledWith("dev1");
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByText(prompt)).toBeNull();
  });

  it("renders Passkeys (X/10), Backup Codes status, and one-time reveal BottomSheet on trusted devices", async () => {
    await exportAccountPublicKeyJwk();

    vi.spyOn(api, "listPasskeys").mockResolvedValue({
      count: 2,
      max: 10,
      passkeys: [
        {
          credentialId: "pk_1",
          label: "iPhone Face ID",
          backedUp: true,
          createdAt: "2026-12-01T10:00:00.000Z",
          lastUsedAt: "2026-12-04T10:00:00.000Z",
        },
        {
          credentialId: "pk_2",
          label: "Work Laptop",
          backedUp: false,
          createdAt: "2026-12-02T10:00:00.000Z",
          lastUsedAt: null,
        },
      ],
    });
    vi.spyOn(api, "getRecoveryCodesStatus").mockResolvedValue({
      hasCodes: true,
      remainingCount: 2,
      totalCount: 8,
      generatedAt: "2026-12-01T10:00:00.000Z",
    });
    const genCodes = [
      "ABCD-1111-EFGH",
      "IJKL-2222-MNOP",
      "QRST-3333-UVWX",
      "YZ12-4444-3456",
      "7890-5555-ABCD",
      "EFGH-6666-IJKL",
      "MNOP-7777-QRST",
      "UVWX-8888-YZ12",
    ];
    vi.spyOn(api, "generateRecoveryCodes").mockResolvedValue({
      codes: genCodes,
      totalCount: 8,
      generatedAt: "2026-12-05T10:00:00.000Z",
    });

    render(
      <DevicesVaultView
        hasTrustedAccountAccess={true}
        devices={[
          { kid: "dev1", label: "Chrome · Windows", addedAt: "2026-12-01" },
        ]}
        loading={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("iPhone Face ID")).toBeInTheDocument();
    });

    // The passkey counter is hidden until the limit is near (2 of 10 here).
    expect(screen.queryByText("2/10")).not.toBeInTheDocument();
    expect(screen.getByText("Synced")).toBeInTheDocument();
    expect(screen.getByText("Device-only")).toBeInTheDocument();
    expect(screen.getByText("2 of 8 remaining")).toBeInTheDocument();
    expect(
      screen.getByText(/Low backup codes: regenerate soon/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Regenerating invalidates all previous unused codes/i)
    ).toBeInTheDocument();

    // 2-step ConfirmAction for regenerating codes opens the one-time reveal sheet
    fireEvent.click(
      screen.getByRole("button", { name: /Regenerate backup codes/i })
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });

    await waitFor(() => {
      expect(
        screen.getByText("Save your backup codes")
      ).toBeInTheDocument();
    });
    expect(screen.getByText("ABCD-1111-EFGH")).toBeInTheDocument();
    expect(screen.getByText("UVWX-8888-YZ12")).toBeInTheDocument();

    // Closing via "I've saved my codes" clears the reveal sheet
    fireEvent.click(
      screen.getByRole("button", { name: /I've saved my codes/i })
    );
    await waitFor(() => {
      expect(
        screen.queryByText("Save your backup codes")
      ).not.toBeInTheDocument();
    });
  });

  it("shows the Dashboard protection nudge from the first visit (even with 0 groups) when there are 0 passkeys and 0 backup codes", async () => {
    await exportAccountPublicKeyJwk();

    // Brand-new account straight out of onboarding: no groups yet
    const groups: Group[] = [];

    vi.spyOn(api, "listPasskeys").mockResolvedValue({
      count: 0,
      max: 10,
      passkeys: [],
    });
    vi.spyOn(api, "getRecoveryCodesStatus").mockResolvedValue({
      hasCodes: false,
      remainingCount: 0,
      totalCount: 8,
      generatedAt: null,
    });

    render(
      <DashboardView
        groups={groups}
        people={[{ id: "u1", name: "Alice", email: "alice@example.com" }]}
        expenses={[]}
        settlements={[]}
        hasTrustedAccountAccess={true}
        onNewGroup={() => {}}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText("You have no way back in if you lose this device.")
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(
      screen.queryByText("You have no way back in if you lose this device.")
    ).not.toBeInTheDocument();
    // "Later" snoozes (timestamp), it doesn't hide the reminder forever
    expect(
      Number(localStorage.getItem("splitr_recovery_nudge_dismissed_u1"))
    ).toBeGreaterThan(1);
  });

  it("supports Passkey & Backup Recovery Code self-service triggers on WelcomeEntryView and DeviceVerifyView", async () => {
    vi.spyOn(accountRecovery, "isPasskeySupported").mockReturnValue(true);
    const recoverSpy = vi
      .spyOn(accountRecovery, "recoverAccountWithBackupCode")
      .mockResolvedValue({
        personId: "u1",
        name: "Alice",
        email: "alice@example.com",
        remainingRecoveryCodes: 7,
        groups: [],
      });

    const { unmount } = render(<WelcomeEntryView initialMode="existing" />);
    expect(
      screen.getByRole("button", { name: /Use a passkey/i })
    ).toBeInTheDocument();
    // The link works with or without your devices, so it is never hidden.
    expect(
      screen.getByRole("button", { name: /Paste a sign-in link/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Use a backup code/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /have my devices/i }));
    expect(
      screen.getByRole("button", { name: /Use a backup code/i })
    ).toBeInTheDocument();
    unmount();

    useAppStore.setState({
      currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
      pendingApprovalRequest: { requestId: "req1", code: "123456" },
      approvalStatus: "waiting",
    });
    const onUnlocked = vi.fn();

    render(<DeviceVerifyView onUnlocked={onUnlocked} />);
    fireEvent.click(screen.getByRole("button", { name: /have my devices/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Use a backup code/i })
    );

    const emailInput = screen.getByLabelText(
      /Email address/i
    ) as HTMLInputElement;
    expect(emailInput.value).toBe("alice@example.com");

    const codeInput = screen.getByLabelText(
      /^Backup code$/i
    ) as HTMLInputElement;
    fireEvent.change(codeInput, { target: { value: "ab12cd34ef56" } });
    expect(codeInput.value).toBe("AB12-CD34-EF56");

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /^Sign in$/i })
      );
    });

    expect(recoverSpy).toHaveBeenCalledWith(
      "alice@example.com",
      "AB12-CD34-EF56"
    );
    expect(onUnlocked).toHaveBeenCalledTimes(1);
  });
});
