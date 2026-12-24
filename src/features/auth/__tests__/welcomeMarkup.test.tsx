import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/store";
import { WelcomeEntryView } from "@/features/auth/WelcomeEntryView";

// The screen's exact markup in each state, so a refactor cannot change it unnoticed.
vi.mock("@/lib/accountRecovery", async (original) => ({
  ...(await original<typeof import("@/lib/accountRecovery")>()),
  isPasskeySupported: () => true,
}));

const press = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));

describe("welcome markup", () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  it("choose, create and sign in", async () => {
    const { container } = render(<WelcomeEntryView />);
    expect(container.innerHTML).toMatchSnapshot();
    press("Create account");
    expect(container.innerHTML).toMatchSnapshot();
    fireEvent.submit(screen.getByRole("button", { name: "Continue" }).closest("form")!);
    expect(container.innerHTML).toMatchSnapshot();
    press("Back");
    press("Sign in");
    press(/have my devices/);
    expect(container.innerHTML).toMatchSnapshot();
    press("Paste a sign-in link");
    expect(container.innerHTML).toMatchSnapshot();
    fireEvent.change(screen.getByLabelText("Sign-in link"), { target: { value: " " } });
    await act(async () => {
      fireEvent.submit(screen.getByLabelText("Sign-in link").closest("form")!);
    });
    expect(container.innerHTML).toMatchSnapshot();
  });

  it("invited, with a remembered account", () => {
    useAppStore.setState({
      rememberedAccounts: { u1: { id: "u1", name: "Asha", email: "asha@example.com", lastUsedAt: 1 } as never },
    });
    const { container } = render(
      <WelcomeEntryView inviteContext={{ groupName: "Goa", onPreviewViewOnly: () => {} }} />
    );
    expect(container.innerHTML).toMatchSnapshot();
  });
});
