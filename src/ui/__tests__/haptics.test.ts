import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { haptic } from "@/components/haptics";

function mockMatchMedia(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

describe("haptic", () => {
  const vibrate = vi.fn();

  beforeEach(() => {
    vibrate.mockReset();
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: vibrate,
    });
    mockMatchMedia(false);
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "vibrate");
  });

  it("vibrates with the pattern for each kind", () => {
    haptic("tap");
    haptic("success");
    haptic("warning");
    haptic("error");
    expect(vibrate.mock.calls).toEqual([
      [8],
      [[10, 50, 14]],
      [[18, 60, 18]],
      [[24, 50, 24, 50, 24]],
    ]);
  });

  it("does nothing under prefers-reduced-motion", () => {
    mockMatchMedia(true);
    haptic("success");
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("is a no-op when navigator.vibrate is unavailable", () => {
    Reflect.deleteProperty(navigator, "vibrate");
    expect(() => haptic("tap")).not.toThrow();
  });

  it("swallows errors thrown by vibrate", () => {
    vibrate.mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => haptic("error")).not.toThrow();
  });
});
