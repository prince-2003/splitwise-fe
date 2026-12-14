import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/core/queryClient";
import { useAppStore } from "@/core/store";
import { AccountView } from "@/features/account/AccountView";
import { DevicesVaultView } from "@/features/devices/DevicesVaultView";
import { MobileAccountSheet } from "@/features/shell/sidebar/MobileAccountSheet";
import { SidebarFooter } from "@/features/shell/sidebar/SidebarFooter";
import { buildNavUrl, readNavFromUrl } from "@/app/navUrl";

beforeEach(() => {
  localStorage.clear();
  queryClient.clear();
  vi.restoreAllMocks();
  useAppStore.setState({
    currentUser: { id: "u1", name: "Alice Rao", email: "alice@example.com" },
    accountKeyTrusted: true,
    activeNav: "dashboard",
    activeGroupId: null,
    isOnline: true,
    toasts: [],
    pendingApprovalRequest: null,
    approvalStatus: null,
  });
});

describe("Account page", () => {
  it("shows profile, UPI ID and privacy sections", () => {
    render(<AccountView />);
    expect(screen.getByRole("heading", { level: 1, name: "Account" })).toBeInTheDocument();
    expect(screen.getByText("Alice Rao")).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    expect(screen.getByLabelText("Your UPI ID", { selector: "input" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download my data/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete account" })).toBeInTheDocument();
  });

  it("renames the display name inline", async () => {
    const renameCurrentUser = vi.fn(async () => {});
    useAppStore.setState({ renameCurrentUser });
    render(<AccountView />);
    fireEvent.click(screen.getByRole("button", { name: "Edit display name" }));
    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "Alice R" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(renameCurrentUser).toHaveBeenCalledWith("Alice R"));
  });

  it("is mirrored in the URL", () => {
    expect(buildNavUrl("account", null)).toContain("?view=account");
    expect(readNavFromUrl("?view=account")).toEqual({ nav: "account", groupId: null });
  });
});

describe("Devices page no longer holds account settings", () => {
  it("has no UPI, data export or delete rows", () => {
    render(<DevicesVaultView hasTrustedAccountAccess devices={[]} loading={false} />);
    expect(screen.queryByLabelText("Your UPI ID")).toBeNull();
    expect(screen.queryByRole("button", { name: /Download my data/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete account" })).toBeNull();
    expect(screen.queryByText("Profile")).toBeNull();
  });
});

describe("Account entry points", () => {
  it("mobile sheet has an Account row that navigates and closes the sheet", () => {
    const onClose = vi.fn();
    render(
      <MobileAccountSheet
        isOpen
        onClose={onClose}
        hasTrustedAccountAccess
        onOpenIdentity={vi.fn()}
        onOpenAccountLink={vi.fn()}
      />
    );
    expect(screen.queryByText("Edit display name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Account\s*Alice Rao/ }));
    expect(onClose).toHaveBeenCalled();
    expect(useAppStore.getState().activeNav).toBe("account");
  });

  it("desktop profile card opens the account page", () => {
    render(
      <SidebarFooter
        collapsed={false}
        hasTrustedAccountAccess
        isFetching={false}
        onOpenIdentity={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Account: Alice Rao" }));
    expect(useAppStore.getState().activeNav).toBe("account");
  });
});
