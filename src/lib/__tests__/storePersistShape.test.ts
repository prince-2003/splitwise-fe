import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "@/lib/storageConstants";
import { STORE_PERSIST_VERSION } from "@/lib/persistMigrations";
import { useAppStore } from "@/store";

describe("store persist config", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists exactly the expected key set under the expected name/version", () => {
    useAppStore.setState({ simplifyDebts: false, toasts: [{ id: "t", message: "x", type: "info" }] });
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE)!);
    expect(raw.version).toBe(STORE_PERSIST_VERSION);
    expect(Object.keys(raw.state).sort()).toEqual(
      [
        "accountKeyOwnerEmail",
        "accountKeyOwnerId",
        "accountKeyTrusted",
        "accountKids",
        "conflicts",
        "currentUser",
        "heldChanges",
        "pendingNudgeReads",
        "pendingQueue",
        "rememberedAccounts",
        "simplifyDebts",
        "tokens",
        "unconfirmedAccountId",
      ].sort()
    );
  });
});
