import { expect, it } from "vitest";
import { displayName } from "@/domain/sidebarUtils";

it("keeps a short full name and falls back to the first name for a long one", () => {
  expect(displayName("Asha Menon")).toBe("Asha Menon");
  expect(displayName("Dharjinder Singh Sandhu")).toBe("Dharjinder");
  expect(displayName("  Venkataraghavanathan  ")).toBe("Venkataraghavanathan");
});
