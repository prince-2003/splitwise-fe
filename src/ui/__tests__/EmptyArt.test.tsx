import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EmptyArt } from "@/ui/EmptyArt";

describe("EmptyArt", () => {
  it("renders a reserved, aria-hidden box and mounts the figure without throwing", async () => {
    const { container, unmount } = render(<EmptyArt kind="no-groups" />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.getAttribute("aria-hidden")).toBe("true");
    expect(box.className).toContain("w-40");
    expect(box.className).toContain("aspect-[5/4]");
    await waitFor(() => expect(box.querySelector("svg")).not.toBeNull());
    unmount();
    expect(box.querySelector("svg")).toBeNull();
  });

  it.each([
    ["(hover: none)", true],
    ["(hover: hover)", false],
  ])("on a %s screen, plays by itself: %s", async (screenType, plays) => {
    const real = window.matchMedia;
    vi.stubGlobal("matchMedia", (query: string) => ({
      ...real(query),
      matches: query === screenType && query === "(hover: none)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    // jsdom has none, and the figure cannot mount without it.
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    const listen = vi.spyOn(HTMLElement.prototype, "addEventListener");
    const { container, unmount } = render(<EmptyArt kind="no-groups" />);
    const box = container.firstElementChild as HTMLElement;
    await waitFor(() => expect(box.querySelector("svg")).not.toBeNull());
    // The self-running tour is the only thing that watches focus on the box itself.
    const touring = listen.mock.calls.some(
      ([type], i) => type === "focusin" && listen.mock.contexts[i] === box
    );
    expect(touring).toBe(plays);
    unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
});
