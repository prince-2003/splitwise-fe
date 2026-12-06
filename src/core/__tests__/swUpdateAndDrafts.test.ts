import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDraft,
  readDraft,
  STORAGE_KEYS,
  writeDraft,
} from "@/core/storageConstants";
import {
  _resetSwUpdateStateForTests,
  applyPendingSwUpdate,
  hasPendingSwUpdate,
  isApplyingSwUpdate,
  isSwUpdateBannerSnoozed,
  isUpdateBlocked,
  markSwApplying,
  registerPendingSwUpdate,
  setUpdateBlocked,
  snoozeSwUpdateBanner,
  SW_APPLYING_EVENT,
  SW_UPDATE_EVENT,
} from "@/core/swUpdate";

describe("swUpdate gate & auto-enforcer helpers", () => {
  beforeEach(() => {
    _resetSwUpdateStateForTests();
    vi.useFakeTimers();
  });

  afterEach(() => {
    _resetSwUpdateStateForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("tracks pending updates and dispatches SW_APPLYING_EVENT synchronously before trigger(true)", async () => {
    const order: string[] = [];
    const onApplying = () => {
      order.push("applying-event");
    };
    window.addEventListener(SW_APPLYING_EVENT, onApplying);

    const trigger = vi.fn(async (reloadPage?: boolean) => {
      order.push(`trigger:${String(reloadPage)}`);
    });

    const onUpdate = vi.fn();
    window.addEventListener(SW_UPDATE_EVENT, onUpdate);

    registerPendingSwUpdate(trigger);
    expect(hasPendingSwUpdate()).toBe(true);
    expect(onUpdate).toHaveBeenCalledTimes(1);

    await applyPendingSwUpdate();
    expect(order).toEqual(["applying-event", "trigger:true"]);
    expect(hasPendingSwUpdate()).toBe(false);
    expect(isApplyingSwUpdate()).toBe(true);

    window.removeEventListener(SW_APPLYING_EVENT, onApplying);
    window.removeEventListener(SW_UPDATE_EVENT, onUpdate);
  });

  it("enforces isApplying re-entrancy guard against double triggers and controllerchange", async () => {
    const trigger = vi.fn(async () => {});
    const onApplying = vi.fn();
    window.addEventListener(SW_APPLYING_EVENT, onApplying);

    registerPendingSwUpdate(trigger);
    await applyPendingSwUpdate();
    await applyPendingSwUpdate();

    // Simulated controllerchange after apply already started
    expect(markSwApplying()).toBe(false);
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(onApplying).toHaveBeenCalledTimes(1);

    window.removeEventListener(SW_APPLYING_EVENT, onApplying);
  });

  it("snoozes banner without clearing pendingUpdateAvailable and expires cleanly", () => {
    const trigger = vi.fn(async () => {});
    const onUpdate = vi.fn();
    window.addEventListener(SW_UPDATE_EVENT, onUpdate);

    registerPendingSwUpdate(trigger);
    snoozeSwUpdateBanner(120_000);

    expect(hasPendingSwUpdate()).toBe(true);
    expect(isSwUpdateBannerSnoozed()).toBe(true);
    expect(onUpdate).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(119_999);
    expect(isSwUpdateBannerSnoozed()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(isSwUpdateBannerSnoozed()).toBe(false);
    expect(hasPendingSwUpdate()).toBe(true);
    expect(onUpdate).toHaveBeenCalledTimes(3);

    window.removeEventListener(SW_UPDATE_EVENT, onUpdate);
  });

  it("tracks updateBlocked gate state", () => {
    expect(isUpdateBlocked()).toBe(false);
    setUpdateBlocked(true);
    expect(isUpdateBlocked()).toBe(true);
    setUpdateBlocked(false);
    expect(isUpdateBlocked()).toBe(false);
  });
});

describe("sessionStorage draft persistence helpers", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("writes, reads for matching userId, isolates foreign users, and clears drafts", () => {
    writeDraft(STORAGE_KEYS.DRAFT_EXPENSE, {
      userId: "u1",
      title: "Dinner",
      updatedAt: Date.now(),
    });

    const u1Draft = readDraft<{ userId: string; title: string; updatedAt: number }>(
      STORAGE_KEYS.DRAFT_EXPENSE,
      "u1"
    );
    expect(u1Draft?.title).toBe("Dinner");

    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "u2")).toBeNull();
    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "")).toBeNull();

    clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
    expect(readDraft(STORAGE_KEYS.DRAFT_EXPENSE, "u1")).toBeNull();
  });

  it("expires drafts older than 24 hours and removes stale entries", () => {
    const staleAt = Date.now() - STORAGE_KEYS.DRAFT_MAX_AGE_MS - 1;
    writeDraft(STORAGE_KEYS.DRAFT_SETTLE, {
      userId: "u1",
      amountStr: "250",
      updatedAt: staleAt,
    });

    expect(readDraft(STORAGE_KEYS.DRAFT_SETTLE, "u1")).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEYS.DRAFT_SETTLE)).toBeNull();
  });

  it("handles corrupt sessionStorage payloads without throwing", () => {
    sessionStorage.setItem(STORAGE_KEYS.DRAFT_GROUP, "{not-valid-json");
    expect(readDraft(STORAGE_KEYS.DRAFT_GROUP, "u1")).toBeNull();
  });
});
