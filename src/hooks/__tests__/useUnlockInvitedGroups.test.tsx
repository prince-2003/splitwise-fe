import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type RawUserGroup } from "@/core/apiClient";
import * as deviceAuth from "@/core/deviceAuth";
import { useAppStore } from "@/core/store";
import { useUnlockInvitedGroups } from "@/hooks/useUnlockInvitedGroups";

const group = (id: string) => ({ _id: id, name: id, members: [] }) as unknown as RawUserGroup;

afterEach(() => {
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
    const first = [group("a"), group("b"), group("c")];

    const { rerender } = renderHook(({ groups }) => useUnlockInvitedGroups("u1", true, groups), {
      initialProps: { groups: first },
    });
    await vi.waitFor(() => expect(Object.keys(useAppStore.getState().tokens)).toHaveLength(3));
    expect(unlock).toHaveBeenCalledTimes(1);

    rerender({ groups: [...first, group("d")] });
    await vi.waitFor(() => expect(unlock).toHaveBeenCalledTimes(2));
  });
});
