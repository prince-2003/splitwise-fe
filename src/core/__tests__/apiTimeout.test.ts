import { afterEach, describe, expect, it, vi } from "vitest";
import { fetch } from "@/core/api/http";

describe("api request time limit", () => {
  afterEach(() => vi.unstubAllGlobals());

  // A refresh now joins the request in flight, so a read on a dead connection must give up.
  it("limits reads, and leaves writes alone so they are never sent twice", async () => {
    const spy = vi.fn<typeof globalThis.fetch>(async () => new Response("{}"));
    vi.stubGlobal("fetch", spy);

    await fetch("/x");
    await fetch("/x", { method: "POST" });

    expect(spy.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(spy.mock.calls[1][1]?.signal).toBeUndefined();
  });

  it("explains a timeout in plain words", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("signal timed out", "TimeoutError");
    });
    await expect(fetch("/x")).rejects.toThrow("took too long");
  });
});
