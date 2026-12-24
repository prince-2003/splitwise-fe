import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSwUpdate } from "@/app/lifecycle/useSwUpdate";
import {
  _resetSwUpdateStateForTests,
  applyPendingSwUpdate,
  registerPendingSwUpdate,
} from "@/lib/swUpdate";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  Object.defineProperty(document, "hidden", { configurable: true, value: state === "hidden" });
}

describe("service worker update prompt", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    _resetSwUpdateStateForTests();
    setVisibility("visible");
  });

  afterEach(() => {
    vi.useRealTimers();
    setVisibility("visible");
  });

  it("never reloads on its own while the app is on screen", () => {
    const trigger = vi.fn(async () => {});
    const { result } = renderHook(() => useSwUpdate(false, 0));
    act(() => registerPendingSwUpdate(trigger));
    expect(result.current.swUpdateReady).toBe(true);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(trigger).not.toHaveBeenCalled();
  });

  it("installs on 'Update now' or once the app is backgrounded", () => {
    const trigger = vi.fn(async () => {});
    renderHook(() => useSwUpdate(false, 0));
    act(() => registerPendingSwUpdate(trigger));

    act(() => {
      setVisibility("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(trigger).toHaveBeenCalledWith(true);

    _resetSwUpdateStateForTests();
    const tapped = vi.fn(async () => {});
    registerPendingSwUpdate(tapped);
    void applyPendingSwUpdate();
    expect(tapped).toHaveBeenCalledWith(true);
  });

  it("waits for unsynced changes before installing in the background", () => {
    const trigger = vi.fn(async () => {});
    renderHook(() => useSwUpdate(false, 2));
    act(() => registerPendingSwUpdate(trigger));
    act(() => {
      setVisibility("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(trigger).not.toHaveBeenCalled();
  });
});
