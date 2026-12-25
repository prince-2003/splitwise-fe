import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type RawUserGroup } from "@/lib/api";
import * as deviceAuth from "@/lib/deviceAuth";
import { useAppStore } from "@/store";
import { useUnlockInvitedGroups } from "@/lib/useUnlockInvitedGroups";

const group = (id: string) => ({ _id: id, name: id, members: [] }) as unknown as RawUserGroup;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAppStore.setState({ tokens: {} });
});

describe("useUnlockInvitedGroups", () => {
  it("asks the server once however many groups it unlocks, and again for a new one", async () => {
    vi.spyOn(deviceAuth, "exportAccountPublicKeyJwk").mockResolvedValue({} as JsonWebKey as never);
    vi.spyOn(deviceAuth, "bindAccountKeyToGroup").mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 5)) as never
    );
    const unlock = vi.spyOn(api, "unlockInvitedGroups").mockResolvedValue({
      groups: [{ groupId: "a" }, { groupId: "b" }, { groupId: "c" }],
      lockedGroupCount: 0,
    } as never);
    useAppStore.setState({ currentUser: { id: "u1", name: "U", email: "u@example.com" } });
    const first = [group("a"), group("b"), group("c")];

    const { rerender } = renderHook(({ groups }) => useUnlockInvitedGroups("u1", true, groups), {
      initialProps: { groups: first },
    });
    await vi.waitFor(() => expect(Object.keys(useAppStore.getState().tokens)).toHaveLength(3));
    expect(unlock).toHaveBeenCalledTimes(1);

    rerender({ groups: [...first, group("d")] });
    await vi.waitFor(() => expect(unlock).toHaveBeenCalledTimes(2));
  });

  it("asks once even though the app and several modals each mount it", async () => {
    vi.spyOn(deviceAuth, "exportAccountPublicKeyJwk").mockResolvedValue({} as JsonWebKey as never);
    vi.spyOn(deviceAuth, "bindAccountKeyToGroup").mockResolvedValue(undefined as never);
    const unlock = vi.spyOn(api, "unlockInvitedGroups").mockResolvedValue({ groups: [], lockedGroupCount: 1 } as never);
    const groups = [group("a")];
    useAppStore.setState({ currentUser: { id: "u2", name: "U", email: "u@example.com" } });

    for (let i = 0; i < 6; i++) renderHook(() => useUnlockInvitedGroups("u2", true, groups));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(unlock).toHaveBeenCalledTimes(1);

    // Signing out forgets, so the next sign-in asks again.
    renderHook(() => useUnlockInvitedGroups("", false, groups));
    renderHook(() => useUnlockInvitedGroups("u2", true, groups));
    await vi.waitFor(() => expect(unlock).toHaveBeenCalledTimes(2));
  });
});
