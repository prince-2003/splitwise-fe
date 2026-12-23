import { QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { queryClient, refetchActiveQueries } from "@/core/queryClient";

function watch() {
  const calls: (() => void)[] = [];
  const observer = new QueryObserver(queryClient, {
    queryKey: ["refetch-active-test"],
    queryFn: () => new Promise<number>((resolve) => calls.push(() => resolve(calls.length))),
  });
  const unsubscribe = observer.subscribe(() => {});
  const settle = async () => {
    calls[calls.length - 1]();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { calls, settle, unsubscribe };
}

describe("refetchActiveQueries", () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    queryClient.clear();
  });

  it("does not resend a request that is already in flight", async () => {
    const q = watch();
    stop = q.unsubscribe;
    await q.settle();

    const first = refetchActiveQueries();
    const second = refetchActiveQueries();
    expect(q.calls).toHaveLength(2);
    await q.settle();
    await Promise.all([first, second]);
  });

  it("still refetches fresh data once nothing is in flight", async () => {
    const q = watch();
    stop = q.unsubscribe;
    await q.settle();

    const done = refetchActiveQueries();
    expect(q.calls).toHaveLength(2);
    await q.settle();
    await done;
  });

  it("skips data loaded within minAgeMs, but not data marked invalid", async () => {
    const q = watch();
    stop = q.unsubscribe;
    await q.settle();

    await refetchActiveQueries(5_000);
    expect(q.calls).toHaveLength(1);

    await queryClient.invalidateQueries({ refetchType: "none" });
    const done = refetchActiveQueries(5_000);
    expect(q.calls).toHaveLength(2);
    await q.settle();
    await done;
  });
});
