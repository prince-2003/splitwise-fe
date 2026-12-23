import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { migratePersistedStore, STORE_PERSIST_VERSION } from "@/core/persistMigrations";
import { clearGuestSecret, readGuestSecret, STORAGE_KEYS, writeGuestSecret } from "@/core/storageConstants";
import type { GroupTokens } from "@/core/types";
import { omitGroupSecret, sanitizeTokensForPersist } from "@/core/store/helpers";
import type { AppStore } from "@/core/store/types";
import { createUiSlice } from "@/core/store/uiSlice";
import { createSessionSlice } from "@/core/store/sessionSlice";
import { createDevicesSlice } from "@/core/store/devicesSlice";
import { createQueueSlice } from "@/core/store/queueSlice";
import { createNudgesSlice } from "@/core/store/nudgesSlice";
import { createLedgerSlice } from "@/core/store/ledgerSlice";
import { createGroupsSlice } from "@/core/store/groupsSlice";
import { createMembersSlice } from "@/core/store/membersSlice";

export { inferCategory } from "@/core/categories";
export type { NavSection } from "@/core/types";
export * from "@/core/store/helpers";
export type {
  AppStore,
  ApprovalStatus,
  IncomingApproval,
  PendingApproval,
  RememberedAccount,
  SignOutOptions,
} from "@/core/store/types";

export const useAppStore = create<AppStore>()(
  persist(
    (...a) => ({
      ...createUiSlice(...a),
      ...createSessionSlice(...a),
      ...createDevicesSlice(...a),
      ...createQueueSlice(...a),
      ...createNudgesSlice(...a),
      ...createLedgerSlice(...a),
      ...createGroupsSlice(...a),
      ...createMembersSlice(...a),
    }),
    {
      name: STORAGE_KEYS.ZUSTAND_STORE,
      storage: createJSONStorage(() => localStorage),
      // Holds the offline queue: migrations must be lossless (see persistMigrations.ts).
      version: STORE_PERSIST_VERSION,
      migrate: (persisted, version) =>
        migratePersistedStore(persisted, version) as unknown as AppStore,
      partialize: (state) => ({
        currentUser: state.currentUser,
        accountKeyTrusted: state.accountKeyTrusted,
        accountKeyOwnerEmail: state.accountKeyOwnerEmail,
        accountKeyOwnerId: state.accountKeyOwnerId,
        // Accounts kept signed in on this browser (keys live in IndexedDB; no secrets here).
        rememberedAccounts: state.rememberedAccounts,
        tokens: sanitizeTokensForPersist(state.tokens),
        pendingQueue: state.pendingQueue,
        pendingNudgeReads: state.pendingNudgeReads,
        conflicts: state.conflicts,
        heldChanges: state.heldChanges,
        simplifyDebts: state.simplifyDebts,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state || !state.tokens) return;
        let hadLegacySecret = false;
        const scrubbed: Record<string, GroupTokens> = {};
        for (const [gid, tok] of Object.entries(state.tokens)) {
          if (!tok) continue;
          if ("groupSecret" in tok && tok.groupSecret !== undefined) {
            hadLegacySecret = true;
          }
          if (tok.keyRegistered) {
            clearGuestSecret(gid);
            scrubbed[gid] = omitGroupSecret(tok);
          } else {
            const sessionSecret = readGuestSecret(gid);
            if (tok.groupSecret && !sessionSecret) {
              writeGuestSecret(gid, tok.groupSecret);
            }
            const effectiveSecret = tok.groupSecret || sessionSecret;
            const base = omitGroupSecret(tok);
            scrubbed[gid] = effectiveSecret
              ? { ...base, groupSecret: effectiveSecret }
              : base;
          }
        }
        state.tokens = scrubbed;
        if (hadLegacySecret && typeof localStorage !== "undefined") {
          try {
            const raw = localStorage.getItem(STORAGE_KEYS.ZUSTAND_STORE);
            if (raw) {
              const parsed = JSON.parse(raw) as {
                state?: { tokens?: Record<string, GroupTokens> };
                version?: number;
              };
              if (parsed?.state) {
                parsed.state.tokens = sanitizeTokensForPersist(scrubbed);
                localStorage.setItem(
                  STORAGE_KEYS.ZUSTAND_STORE,
                  JSON.stringify(parsed)
                );
              }
            }
          } catch {
            // Ignore storage rewrite errors
          }
        }
      },
    }
  )
);
