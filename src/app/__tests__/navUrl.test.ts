import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/store";
import {
  buildNavUrl,
  isRestoredGroupUrl,
  readNavFromUrl,
  restoreNavFromUrl,
} from "@/app/routing/navUrl";

function setUrl(search: string) {
  window.history.replaceState(null, "", `/${search}`);
}

describe("page restore after reload", () => {
  beforeEach(() => {
    useAppStore.setState({
      currentUser: { id: "u1", name: "Ananya", email: "ananya@example.com" },
      activeNav: "dashboard",
      activeGroupId: null,
    });
  });

  afterEach(() => setUrl(""));

  it("mirrors every page into the URL", () => {
    setUrl("");
    expect(buildNavUrl("dashboard", null)).toBe("/");
    expect(buildNavUrl("group", "g1")).toBe("/?group=g1");
    expect(buildNavUrl("activity", null)).toBe("/?view=activity");
    expect(buildNavUrl("friends", null)).toBe("/?view=friends");
    expect(buildNavUrl("devices", null)).toBe("/?view=devices");
  });

  it("parses page URLs but never treats invite or sign-in links as a page", () => {
    expect(readNavFromUrl("?view=activity")).toEqual({ nav: "activity", groupId: null });
    expect(readNavFromUrl("?group=abc123")).toEqual({ nav: "group", groupId: "abc123" });
    expect(readNavFromUrl("?view=group")).toBeNull();
    expect(readNavFromUrl("?view=bogus")).toBeNull();
    expect(readNavFromUrl("?group=abc&secret=s")).toBeNull();
    expect(readNavFromUrl("?group=abc&claim=c")).toBeNull();
    expect(readNavFromUrl("?group=abc&link=l")).toBeNull();
    expect(readNavFromUrl("?accountLink=t")).toBeNull();
    expect(readNavFromUrl("?group=%3Cscript%3E")).toBeNull();
  });

  it("reopens the same page for a signed-in user", () => {
    setUrl("?view=devices");
    restoreNavFromUrl();
    expect(useAppStore.getState().activeNav).toBe("devices");

    setUrl("?group=g42");
    restoreNavFromUrl();
    expect(useAppStore.getState().activeNav).toBe("group");
    expect(useAppStore.getState().activeGroupId).toBe("g42");
    // ...and the boot flow knows not to treat it as an invite link.
    expect(isRestoredGroupUrl("g42")).toBe(true);
  });

  it("leaves guests on the invite flow", () => {
    useAppStore.setState({ currentUser: null });
    setUrl("?group=g42");
    restoreNavFromUrl();
    expect(useAppStore.getState().activeNav).toBe("dashboard");
    expect(isRestoredGroupUrl("g42")).toBe(false);
  });
});
