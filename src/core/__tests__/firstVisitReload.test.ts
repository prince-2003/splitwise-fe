import { describe, expect, it, vi } from "vitest";
import { reloadOnNewServiceWorker } from "@/core/swUpdate";

function fakeServiceWorker(controller: object | null) {
  let onChange = () => {};
  return {
    sw: {
      controller: controller as ServiceWorker | null,
      addEventListener: (_type: string, listener: unknown) => {
        onChange = listener as () => void;
      },
    },
    change: () => onChange(),
  };
}

describe("reload when the service worker changes", () => {
  // The first worker taking over is not an update, and reloading then drops a link's secret.
  it("stays put on a browser's first visit, and reloads for a later update", () => {
    const reload = vi.fn();
    const { sw, change } = fakeServiceWorker(null);
    reloadOnNewServiceWorker(sw, reload);
    change();
    expect(reload).not.toHaveBeenCalled();
    change();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
