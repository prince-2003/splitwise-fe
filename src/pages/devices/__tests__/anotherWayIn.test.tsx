import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as webAuthn from "@simplewebauthn/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import { clearAllDeviceKeys, exportAccountPublicKeyJwk } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { useAppStore } from "@/store";
import { SecurityRecoverySections } from "@/pages/devices/SecurityRecoverySections";

vi.mock("@simplewebauthn/browser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/browser")>()),
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
  browserSupportsWebAuthn: vi.fn(() => true),
}));
globalThis.fetch = vi.fn(async () => Response.json({}, { status: 500 }));

const NEEDS = () => new ApiError(403, "Reload Splitr to do this.", { code: "ACCOUNT_CHANGE_NEEDS_CODE" });
const passkeyProof = { challengeId: "c1", assertion: { id: "p1" } };
const signed = (body: object) => ["u1", expect.any(String), body];
const click = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));
let passkeyCount: number;

beforeEach(async () => {
  localStorage.clear();
  queryClient.clear();
  await clearAllDeviceKeys();
  vi.restoreAllMocks();
  vi.mocked(webAuthn.browserSupportsWebAuthn).mockReturnValue(true);
  vi.mocked(webAuthn.startAuthentication).mockReset().mockResolvedValue({ id: "p1" } as never);
  vi.mocked(webAuthn.startRegistration).mockReset().mockResolvedValue({ id: "p2" } as never);
  await exportAccountPublicKeyJwk();
  useAppStore.setState({
    currentUser: { id: "u1", name: "Alice", email: "alice@example.com" },
    accountKeyTrusted: true, tokens: {}, isOnline: true, toasts: [], unconfirmedAccountId: null,
  });
  passkeyCount = 1;
  vi.spyOn(api, "listPasskeys").mockImplementation(async () => ({
    count: passkeyCount,
    max: 10,
    passkeys: passkeyCount ? [{ credentialId: "p1", label: "Phone", backedUp: true, createdAt: "2026-12-01T10:00:00.000Z" }] : [],
  }));
  vi.spyOn(api, "getRecoveryCodesStatus").mockResolvedValue({ hasCodes: true, remainingCount: 5, totalCount: 8, generatedAt: null });
  vi.spyOn(api, "getRecoveryEmail").mockResolvedValue({ maskedEmail: null, addedAt: null });
  vi.spyOn(api, "getPasskeyConfirmOptions").mockResolvedValue({ challengeId: "c1", options: { challenge: "abc" } });
  vi.spyOn(api, "requestChangeCode").mockResolvedValue({ sent: true, expiresInSeconds: 600, resendAfterSeconds: 60 });
  vi.spyOn(api, "verifyChangeCode").mockResolvedValue({ emailProofToken: "proof", expiresInSeconds: 900 });
});

const show = async () => {
  render(<SecurityRecoverySections hasTrustedAccountAccess />);
  await screen.findByText("5 of 8 remaining");
  if (passkeyCount) await screen.findByText("Phone");
};
const enterCode = async () => {
  fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "482916" } });
  await click("Verify");
};

describe("another passkey", () => {
  const options = { challengeId: "r1", options: { challenge: "abc" } as never };

  it("is confirmed with an existing passkey, and no email is sent", async () => {
    const start = vi.spyOn(api, "getPasskeyRegisterOptions").mockRejectedValueOnce(NEEDS()).mockResolvedValue(options);
    const save = vi.spyOn(api, "verifyPasskeyRegistration").mockResolvedValue({ verified: true, passkey: {} as never });
    await show();
    await click("Add passkey");
    await screen.findByRole("dialog", { name: "Add another passkey" });
    await click("Use a passkey");
    expect(start).toHaveBeenLastCalledWith(...signed({ passkeyProof }));
    // Browsers want a fresh tap for the second passkey dialog.
    expect(webAuthn.startRegistration).not.toHaveBeenCalled();
    await click("Create passkey");
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ challengeId: "r1" }), "u1", expect.any(String));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.requestChangeCode).not.toHaveBeenCalled();
  });

  it("is confirmed with an emailed code instead", async () => {
    const start = vi.spyOn(api, "getPasskeyRegisterOptions").mockRejectedValueOnce(NEEDS()).mockResolvedValue(options);
    await show();
    await click("Add passkey");
    await click("Email me a code instead");
    expect(api.requestChangeCode).toHaveBeenCalledWith({ action: "add_passkey", inbox: "main" }, "u1", expect.any(String));
    await enterCode();
    expect(start).toHaveBeenLastCalledWith(...signed({ emailProofToken: "proof" }));
    expect(await screen.findByRole("button", { name: "Create passkey" })).toBeInTheDocument();
  });

  it("the first one needs nothing more", async () => {
    passkeyCount = 0;
    vi.spyOn(api, "getPasskeyRegisterOptions").mockResolvedValue(options);
    const save = vi.spyOn(api, "verifyPasskeyRegistration").mockResolvedValue({ verified: true, passkey: {} as never });
    await show();
    await click("Add passkey");
    expect(save).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("new backup codes", () => {
  const CODES = { codes: ["ABCD-1111-EFGH"], totalCount: 8, generatedAt: "2026-12-05T10:00:00.000Z" };
  const regenerate = async () => {
    await click("Regenerate backup codes");
    await click("Confirm");
  };

  it("are shown after confirming with a passkey", async () => {
    const make = vi.spyOn(api, "generateRecoveryCodes").mockRejectedValueOnce(NEEDS()).mockResolvedValue(CODES);
    await show();
    await regenerate();
    await click("Use a passkey");
    expect(make).toHaveBeenLastCalledWith(...signed({ passkeyProof }));
    expect(await screen.findByText("ABCD-1111-EFGH")).toBeInTheDocument();
  });

  it("without a passkey the emailed code is asked for right away", async () => {
    passkeyCount = 0;
    const make = vi.spyOn(api, "generateRecoveryCodes").mockRejectedValueOnce(NEEDS()).mockResolvedValue(CODES);
    await show();
    await regenerate();
    await enterCode();
    expect(api.requestChangeCode).toHaveBeenCalledWith({ action: "new_backup_codes", inbox: "main" }, "u1", expect.any(String));
    expect(make).toHaveBeenLastCalledWith(...signed({ emailProofToken: "proof" }));
    expect(await screen.findByText("ABCD-1111-EFGH")).toBeInTheDocument();
  });

  it("a passkey that is not accepted says so and leaves the email way open", async () => {
    vi.spyOn(api, "generateRecoveryCodes").mockRejectedValueOnce(NEEDS()).mockRejectedValue(new ApiError(401, "Passkey not recognized."));
    await show();
    await regenerate();
    await click("Use a passkey");
    expect(await screen.findByRole("alert")).toHaveTextContent("Passkey not recognized.");
    expect(screen.getByRole("button", { name: "Email me a code instead" })).toBeInTheDocument();
  });
});
