import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
});
