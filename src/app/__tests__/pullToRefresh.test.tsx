import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { PullToRefresh } from "@/app/shell/PullToRefresh";
import {
  PULL_MAX_OFFSET,
  PULL_THRESHOLD,
  classifyMove,
  isThresholdReached,
  pullOffset,
  shouldStartPull,
} from "@/app/shell/pullToRefreshLogic";

const base = {
  scrollTop: 0,
  touchCount: 1,
  blockedTarget: false,
  overlayOpen: false,
  busy: false,
};

describe("pull-to-refresh logic", () => {
  it("applies resistance and caps the offset", () => {
    expect(pullOffset(-20)).toBe(0);
    expect(pullOffset(60)).toBe(30);
    expect(pullOffset(1000)).toBe(PULL_MAX_OFFSET);
  });

  it("reaches the threshold at the right offset", () => {
    expect(isThresholdReached(PULL_THRESHOLD - 1)).toBe(false);
    expect(isThresholdReached(PULL_THRESHOLD)).toBe(true);
  });

  it("only starts from a fresh single touch at the top", () => {
    expect(shouldStartPull(base)).toBe(true);
    expect(shouldStartPull({ ...base, scrollTop: 1 })).toBe(false);
    expect(shouldStartPull({ ...base, touchCount: 2 })).toBe(false);
    expect(shouldStartPull({ ...base, blockedTarget: true })).toBe(false);
    expect(shouldStartPull({ ...base, overlayOpen: true })).toBe(false);
    expect(shouldStartPull({ ...base, busy: true })).toBe(false);
  });

  it("classifies drags", () => {
    expect(classifyMove(2, 3)).toBe("wait");
    expect(classifyMove(0, 20)).toBe("pull");
    expect(classifyMove(0, -20)).toBe("cancel");
    expect(classifyMove(30, 20)).toBe("cancel");
  });
});

function drag(target: Element, dy: number) {
  fireEvent.touchStart(target, { touches: [{ clientX: 100, clientY: 100 }] });
  fireEvent.touchMove(target, { touches: [{ clientX: 100, clientY: 100 + 20 }] });
  fireEvent.touchMove(target, { touches: [{ clientX: 100, clientY: 100 + dy }] });
  fireEvent.touchEnd(target);
}

describe("PullToRefresh component", () => {
  afterEach(() => vi.restoreAllMocks());

  it("calls onRefresh once after a pull past the threshold", () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    render(<PullToRefresh onRefresh={onRefresh} />);
    drag(document.body, 200);
    drag(document.body, 200); // overlapping attempt while refreshing
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh on a short pull", () => {
    const onRefresh = vi.fn();
    render(<PullToRefresh onRefresh={onRefresh} />);
    drag(document.body, 60);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("ignores touches that start inside an input", () => {
    const onRefresh = vi.fn();
    const { container } = render(
      <div>
        <input data-testid="field" />
        <PullToRefresh onRefresh={onRefresh} />
      </div>
    );
    drag(container.querySelector("input")!, 200);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
