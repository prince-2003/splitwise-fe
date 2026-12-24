import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NavSection } from "@/domain/types";
import { usePwaBackStack } from "@/app/routing/usePwaBackStack";

type Page = { nav: NavSection; groupId: string | null; overlay: boolean };

function setup() {
  let page: Page = { nav: "dashboard", groupId: null, overlay: false };
  const view = renderHook(
    (p: Page) =>
      usePwaBackStack({
        activeNav: p.nav,
        activeGroupId: p.groupId,
        anyOverlayOpen: p.overlay,
        onCloseAllOverlays: () => show({ ...page, overlay: false }),
        onRestoreNav: (nav, groupId) => show({ ...page, nav, groupId }),
      }),
    { initialProps: page }
  );
  function show(next: Page) {
    page = next;
    view.rerender(page);
  }
  const settle = () => act(() => new Promise((r) => setTimeout(r, 30)));
  return {
    page: () => page,
    async open(nav: NavSection, groupId: string | null = null, overlay = false) {
      act(() => show({ nav, groupId, overlay }));
      await settle();
    },
    async back() {
      act(() => window.history.back());
      await settle();
    },
  };
}

describe("back gesture", () => {
  afterEach(cleanup);
  beforeEach(() => window.history.pushState(null, "", "/"));

  it("leaves any tab for the dashboard, however many tabs were visited", async () => {
    const app = setup();
    await app.open("activity");
    await app.open("friends");
    await app.open("devices");
    await app.back();
    expect(app.page().nav).toBe("dashboard");
  });

  it("leaves a group for the page it was opened from, not the groups seen before", async () => {
    const app = setup();
    await app.open("friends");
    await app.open("group", "a");
    await app.open("group", "b");
    await app.back();
    expect(app.page().nav).toBe("friends");
    await app.back();
    expect(app.page().nav).toBe("dashboard");
  });

  it("does not return to a page already left through the app's own buttons", async () => {
    const app = setup();
    await app.open("friends");
    await app.open("group", "a");
    await app.open("dashboard");
    await app.open("activity");
    await app.back();
    expect(app.page().nav).toBe("dashboard");
    expect(window.history.state.splitrDepth).toBe(0);
  });

  it("goes to another tab from inside a group, then back to the dashboard", async () => {
    const app = setup();
    await app.open("friends");
    await app.open("group", "a");
    await app.open("activity");
    expect(app.page().nav).toBe("activity");
    await app.back();
    expect(app.page().nav).toBe("dashboard");
  });

  it("closes a sheet first, and copes with a sheet that navigates away", async () => {
    const app = setup();
    await app.open("group", "a");
    await app.open("group", "a", true);
    await app.back();
    expect(app.page()).toEqual({ nav: "group", groupId: "a", overlay: false });
    await app.open("group", "a", true);
    await app.open("dashboard");
    expect(app.page().nav).toBe("dashboard");
    expect(window.history.state.splitrDepth).toBe(0);
  });
});
