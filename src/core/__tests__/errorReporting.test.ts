import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Breadcrumb, ErrorEvent } from "@sentry/browser";
import {
  __resetErrorReportingForTests,
  initErrorReporting,
  scrubBreadcrumb,
  scrubEvent,
  stripUrl,
} from "@/core/errorReporting";

const sentryImport = vi.hoisted(() => vi.fn());
vi.mock("@sentry/browser", () => {
  sentryImport();
  return { init: vi.fn(), captureException: vi.fn() };
});

const mkEvent = (over: Record<string, unknown> = {}) =>
  ({ type: undefined, ...over }) as unknown as ErrorEvent;

beforeEach(() => {
  __resetErrorReportingForTests();
});

describe("stripUrl", () => {
  it("drops the query of an invite link", () => {
    expect(
      stripUrl("https://splitr.app/join?group=g1&secret=abc&claim=c&link=l")
    ).toBe("https://splitr.app/join");
  });
  it("drops the hash", () => {
    expect(stripUrl("https://splitr.app/a/b#secret=x")).toBe(
      "https://splitr.app/a/b"
    );
  });
  it("handles relative URLs", () => {
    expect(stripUrl("/join?secret=abc#x")).toBe("/join");
  });
  it("never throws on garbage", () => {
    expect(() => stripUrl("http://[bad?x=1")).not.toThrow();
    expect(() => stripUrl(undefined as unknown as string)).not.toThrow();
    expect(stripUrl("http://[bad?x=1")).not.toContain("x=1");
  });
});

describe("scrubEvent", () => {
  it("redacts exception values, strips request, drops user", () => {
    const token = "A".repeat(40);
    const ev = scrubEvent(
      mkEvent({
        message: "oops bob@example.com",
        exception: {
          values: [{ value: `failed for alice@example.com with ${token}` }],
        },
        request: {
          url: "https://splitr.app/join?secret=zzz",
          query_string: "secret=zzz",
          cookies: { a: "b" },
          data: { x: 1 },
          headers: {
            Referer: "https://splitr.app/?secret=zzz",
            "User-Agent": "UA",
          },
        },
        user: { id: "u1", email: "a@b.co" },
      })
    )!;
    const value = ev.exception!.values![0].value!;
    expect(value).not.toContain("alice@example.com");
    expect(value).not.toContain(token);
    expect(ev.message).not.toContain("bob@example.com");
    expect(ev.request!.url).toBe("https://splitr.app/join");
    expect(ev.request!.query_string).toBeUndefined();
    expect(ev.request!.cookies).toBeUndefined();
    expect(ev.request!.data).toBeUndefined();
    expect(ev.request!.headers).toEqual({ "User-Agent": "UA" });
    expect(ev.user).toBeUndefined();
  });

  it("scrubs breadcrumbs on the event", () => {
    const ev = scrubEvent(
      mkEvent({
        breadcrumbs: [
          { category: "console", level: "log", message: "x" },
          { category: "navigation", data: { to: "/a?secret=1" } },
        ],
      })
    )!;
    expect(ev.breadcrumbs).toHaveLength(1);
    expect(ev.breadcrumbs![0].data!.to).toBe("/a");
  });

  it("caps events per page load at 25", () => {
    for (let i = 0; i < 25; i++) expect(scrubEvent(mkEvent())).not.toBeNull();
    expect(scrubEvent(mkEvent())).toBeNull();
  });
});

describe("scrubBreadcrumb", () => {
  it("strips from/to and url", () => {
    const c = scrubBreadcrumb({
      category: "navigation",
      data: {
        from: "/a?secret=1",
        to: "https://x.app/b?secret=2#h",
        url: "https://x.app/c?claim=3",
      },
    } as Breadcrumb)!;
    expect(c.data).toEqual({
      from: "/a",
      to: "https://x.app/b",
      url: "https://x.app/c",
    });
  });
  it("drops console log/debug, keeps redacted warn", () => {
    expect(scrubBreadcrumb({ category: "console", level: "log" })).toBeNull();
    expect(scrubBreadcrumb({ category: "console", level: "debug" })).toBeNull();
    const w = scrubBreadcrumb({
      category: "console",
      level: "warning",
      message: "hi a@b.co",
    })!;
    expect(w.message).not.toContain("a@b.co");
  });
});

describe("initErrorReporting", () => {
  it("is inert without a DSN", async () => {
    const add = vi.spyOn(window, "addEventListener");
    initErrorReporting();
    await new Promise((r) => setTimeout(r, 0));
    expect(add).not.toHaveBeenCalled();
    expect(sentryImport).not.toHaveBeenCalled();
    add.mockRestore();
  });
});
