import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthFlowState } from "@/features/auth/useAuthFlowState";
import type { Person } from "@/domain/types";

function mockMedia(matching: string[]) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (q: string) =>
      ({
        matches: matching.includes(q),
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
}

const user = { id: "u1", name: "A", email: "a@example.com" } as Person;
const base = { hasTrustedAccountAccess: false, pendingApprovalRequestId: undefined };

describe("onboarding carousel gate", () => {
  beforeEach(() => {
    localStorage.clear();
    if (!window.matchMedia) {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: () => ({ matches: false }),
      });
    }
  });
  afterEach(() => vi.restoreAllMocks());

  it("skips the carousel in a desktop browser", () => {
    mockMedia([]);
    const { result } = renderHook(() => useAuthFlowState({ ...base, currentUser: null }));
    expect(result.current.onboarded).toBe(true);
  });

  it("shows it on a phone and in the installed app on first visit", () => {
    mockMedia(["(max-width: 767px)"]);
    expect(
      renderHook(() => useAuthFlowState({ ...base, currentUser: null })).result.current.onboarded
    ).toBe(false);
    mockMedia(["(display-mode: standalone)"]);
    expect(
      renderHook(() => useAuthFlowState({ ...base, currentUser: null })).result.current.onboarded
    ).toBe(false);
  });

  it("does not come back after signing out, however the user signed in", () => {
    mockMedia(["(display-mode: standalone)"]);
    const { result, rerender } = renderHook(
      ({ u }: { u: Person | null }) => useAuthFlowState({ ...base, currentUser: u }),
      { initialProps: { u: null as Person | null } }
    );
    expect(result.current.onboarded).toBe(false);
    act(() => rerender({ u: user })); // signed in without finishing the carousel
    act(() => rerender({ u: null })); // signed out
    expect(result.current.onboarded).toBe(true);
    expect(localStorage.getItem("splitr_onboarded")).toBe("1");
  });
});
