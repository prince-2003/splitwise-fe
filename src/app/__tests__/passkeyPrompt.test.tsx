import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import * as webAuthn from "@simplewebauthn/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import { api } from "@/lib/api";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk, getAccountKeyKid } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/store";

vi.mock("@/lib/deviceAuthWs", () => ({ connectDeviceAuthWs: vi.fn(() => () => {}) }));
vi.mock("@simplewebauthn/browser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/browser")>()),
  startRegistration: vi.fn(),
  browserSupportsWebAuthn: vi.fn(() => true),
}));

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 15_000 });
globalThis.fetch = vi.fn(async () => Response.json({}, { status: 500 }));

const EMAIL = "asha@example.com";
const DAY = 24 * 60 * 60 * 1000;
const PROMPT_KEY = "splitr_passkey_prompt_u1";
const st = () => useAppStore.getState();
const prompt = () => screen.queryByRole("dialog", { name: "Add a passkey" });
const click = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));

/** What the account has set up. */
let passkeys: { credentialId: string; label: string; backedUp: boolean; createdAt: string }[];
let codesLeft: number;
let recoveryEmail: string | null;
const passkey = (backedUp: boolean) => ({ credentialId: "p1", label: "Phone", backedUp, createdAt: "2026-12-01T10:00:00.000Z" });

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  localStorage.setItem("splitr_onboarded", "1");
  queryClient.clear();
  await clearAllDeviceKeys();
  passkeys = [];
  codesLeft = 0;
  recoveryEmail = null;
  vi.mocked(webAuthn.browserSupportsWebAuthn).mockReturnValue(true);
  vi.mocked(webAuthn.startRegistration).mockReset().mockResolvedValue({ id: "p1" } as never);
  useAppStore.setState({
    currentUser: null, accountKeyTrusted: false, accountKeyOwnerEmail: null, accountKeyOwnerId: null,
    accountKids: {}, unconfirmedAccountId: null, oneMoreStep: null, askAboutOldDevice: false,
    rememberedAccounts: {}, tokens: {}, pendingQueue: [], conflicts: [], heldChanges: {},
    activeNav: "dashboard", activeGroupId: null, isOnline: true, toasts: [], emailSheet: null,
    pendingApprovalRequest: null, approvalStatus: null, pendingClaim: null, pendingJoinGroupId: null, devicePicker: null,
  });
  vi.spyOn(api, "getUserGroups").mockResolvedValue([]);
  vi.spyOn(api, "listAccountDevices").mockResolvedValue([]);
  vi.spyOn(api, "listPasskeys").mockImplementation(async () => ({ count: passkeys.length, max: 10, passkeys }));
  vi.spyOn(api, "getRecoveryCodesStatus").mockImplementation(async () => ({
    hasCodes: codesLeft > 0, remainingCount: codesLeft, totalCount: 8, generatedAt: null,
  }));
  vi.spyOn(api, "getRecoveryEmail").mockImplementation(async () => ({ maskedEmail: recoveryEmail, addedAt: null }));
  vi.spyOn(api, "getPasskeyRegisterOptions").mockResolvedValue({ challengeId: "r1", options: { challenge: "abc" } as never });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const openApp = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  );
async function openSignedIn() {
  await exportAccountPublicKeyJwk();
  useAppStore.setState({
    currentUser: { id: "u1", name: "Asha", email: EMAIL },
    accountKeyTrusted: true, accountKeyOwnerId: "u1", accountKeyOwnerEmail: EMAIL,
  });
  openApp();
}
/** Everything the prompt needs to know has loaded. */
const settled = async () => {
  await waitFor(() => expect(api.getRecoveryEmail).toHaveBeenCalled());
  await act(() => new Promise((r) => setTimeout(r, 30)));
};

describe("the passkey prompt", () => {
  it("comes up right after signing up", async () => {
    vi.spyOn(api, "createOrFindUser").mockResolvedValue({
      _id: "u1", name: "Asha", email: EMAIL, keyRegistered: true, emailVerified: true, created: true, groups: [],
    });
    openApp();
    await act(() => st().loginUser("Asha", EMAIL, { emailProofToken: "proof" }));
    expect(await screen.findByRole("dialog", { name: "Add a passkey" })).toBeInTheDocument();
  });

  it("waits for a pending join, then comes up in the group just joined", async () => {
    useAppStore.setState({ pendingJoinGroupId: "g1", joinGroupViaInvite: vi.fn(() => new Promise<never>(() => {})) });
    await openSignedIn();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(prompt()).not.toBeInTheDocument();
    act(() => useAppStore.setState({ pendingJoinGroupId: null }));
    expect(await screen.findByRole("dialog", { name: "Add a passkey" })).toBeInTheDocument();
  });

  it("an existing user sees it once, and again a week after \"Not now\"", async () => {
    // Snoozing the older dashboard banner does not count.
    localStorage.setItem("splitr_recovery_nudge_dismissed_u1", String(Date.now()));
    await openSignedIn();
    await screen.findByRole("dialog", { name: "Add a passkey" });
    await click("Not now");
    await waitFor(() => expect(prompt()).not.toBeInTheDocument());
    expect(Date.now() - Number(localStorage.getItem(PROMPT_KEY))).toBeLessThan(60_000);
    expect(screen.queryByRole("region", { name: "Account backup reminder" })).not.toBeInTheDocument();

    cleanup();
    openApp();
    await settled();
    expect(prompt()).not.toBeInTheDocument();

    cleanup();
    localStorage.setItem(PROMPT_KEY, String(Date.now() - 8 * DAY));
    openApp();
    expect(await screen.findByRole("dialog", { name: "Add a passkey" })).toBeInTheDocument();
  });

  it.each([
    ["a synced passkey", () => (passkeys = [passkey(true)])],
    ["a passkey that stays on this device", () => (passkeys = [passkey(false)])],
    ["backup codes", () => (codesLeft = 3)],
    ["a recovery email", () => (recoveryEmail = "r•••i@example.com")],
    ["a browser without passkeys", () => vi.mocked(webAuthn.browserSupportsWebAuthn).mockReturnValue(false)],
  ])("stays away with %s", async (_what, setUp) => {
    setUp();
    await openSignedIn();
    await settled();
    expect(prompt()).not.toBeInTheDocument();
  });

  it("comes after the question about the old device", async () => {
    await exportAccountPublicKeyJwk();
    vi.mocked(api.listAccountDevices).mockResolvedValue([
      { kid: (await getAccountKeyKid())!, label: "This laptop", addedAt: null },
      { kid: "kid-phone", label: "Old phone", addedAt: null },
    ]);
    useAppStore.setState({ askAboutOldDevice: true });
    await openSignedIn();
    await screen.findByRole("dialog", { name: "Still have your old device?" });
    await settled();
    expect(prompt()).not.toBeInTheDocument();
    await click("I still have it");
    expect(await screen.findByRole("dialog", { name: "Add a passkey" })).toBeInTheDocument();
  });

  const add = async (backedUp: boolean) => {
    vi.spyOn(api, "verifyPasskeyRegistration").mockImplementation(async () => {
      passkeys = [passkey(backedUp)];
      return { verified: true, passkey: passkeys[0] };
    });
    await openSignedIn();
    await screen.findByRole("dialog", { name: "Add a passkey" });
    await click("Add passkey");
  };

  it("a synced passkey is enough", async () => {
    await add(true);
    await waitFor(() => expect(prompt()).not.toBeInTheDocument());
    expect(st().toasts.some((t) => t.message === "Passkey added to your account")).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a passkey that stays on this device suggests a recovery email", async () => {
    await add(false);
    await screen.findByRole("dialog", { name: "Add a recovery email too" });
    await click("Add recovery email");
    expect(st().activeNav).toBe("devices");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("cancelling the browser's own dialog keeps the prompt and says nothing", async () => {
    vi.mocked(webAuthn.startRegistration).mockRejectedValue(Object.assign(new Error("x"), { name: "NotAllowedError" }));
    await openSignedIn();
    await screen.findByRole("dialog", { name: "Add a passkey" });
    await click("Add passkey");
    expect(within(prompt()!).queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("the dashboard reminder", () => {
  const reminder = () => screen.findByRole("region", { name: "Account backup reminder" });

  it("without passkeys in this browser: codes or a recovery email", async () => {
    vi.mocked(webAuthn.browserSupportsWebAuthn).mockReturnValue(false);
    await openSignedIn();
    expect(await reminder()).toHaveTextContent(/Add backup codes or a recovery email/);
  });

  it("a passkey only on this device: a recovery email", async () => {
    passkeys = [passkey(false)];
    await openSignedIn();
    expect(await reminder()).toHaveTextContent(/only works on this device.*recovery email/i);
  });

  it("one way back: a second one", async () => {
    passkeys = [passkey(true)];
    await openSignedIn();
    expect(await reminder()).toHaveTextContent(/second way back/i);
  });

  it("two ways back: nothing", async () => {
    passkeys = [passkey(true)];
    recoveryEmail = "r•••i@example.com";
    await openSignedIn();
    await settled();
    expect(screen.queryByRole("region", { name: "Account backup reminder" })).not.toBeInTheDocument();
  });
});
