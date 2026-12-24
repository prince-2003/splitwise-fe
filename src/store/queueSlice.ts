import { DEVICE_LIMIT_REVOKE_REASON } from "@/contract";
import { api, ApiError, isDeviceRevokedError, revokedReason } from "@/lib/api";
import { generateNonce, MissingDeviceKeyError } from "@/lib/deviceAuth";
import { invalidateGroupQueries, invalidateUserGroups } from "@/lib/queryClient";
import type { SyncConflict } from "@/domain/types";
import type { StateCreator } from "zustand";
import { isNetworkError, isIdempotencyInProgress, buildSyncConflictFromMutation } from "@/store/helpers";
import type { AppStore, QueueSlice } from "@/store/types";

export const createQueueSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  QueueSlice
> = (set, get) => ({
  pendingQueue: [],
  conflicts: [],
  heldChanges: {},

  isSyncingQueue: false,
  syncingGroupIds: [],
  flushQueue: async () => {
    if (!navigator.onLine) return;
    if (get().pendingNudgeReads.length > 0) void get().flushNudgeReads();
    if (get().isSyncingQueue) return;
    if (get().pendingQueue.length === 0) return;
    // Serialize flushes across tabs: two tabs replaying the same persisted
    // queue concurrently race on the server's idempotency lock.
    const locks =
      typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (locks?.request) {
      await locks.request(
        "splitr-flush-queue",
        { ifAvailable: true },
        async (lock) => {
          if (lock) await get()._flushQueueLocked();
        }
      );
      return;
    }
    await get()._flushQueueLocked();
  },

  _flushQueueLocked: async () => {
    if (get().isSyncingQueue || !navigator.onLine) return;
    const queue = [...get().pendingQueue];
    if (queue.length === 0) return;

    const syncingIds = Array.from(new Set(queue.map((q) => q.groupId)));
    set({ isSyncingQueue: true, syncingGroupIds: syncingIds });
    const tempIdMap: Record<string, string> = {};
    const userId = get().currentUser?.id;
    // Signed out meanwhile: what is left belongs to the previous account, not to this session.
    const accountChanged = () => get().currentUser?.id !== userId;
    const touchedGroups = new Set<string>();
    let syncedCount = 0;

    try {
      for (const item of queue) {
        if (accountChanged()) break;
        const t = get().tokens[item.groupId];
        const personId = t?.personId || get().currentUser?.id;
        const resolvedExpenseId =
          item.type === "UPDATE_EXPENSE" || item.type === "DELETE_EXPENSE"
            ? tempIdMap[item.expenseId] ?? item.expenseId
            : undefined;

        if (!t?.keyRegistered || !personId) {
          const permissionMessage =
            "Device permission could not be verified before syncing this change.";
          const conflict = buildSyncConflictFromMutation(
            item,
            "validation_rejected",
            permissionMessage,
            personId,
            undefined,
            resolvedExpenseId
          );
          set((s) => ({
            pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
            conflicts: [...s.conflicts, conflict],
          }));
          get().pushToast(permissionMessage, "error");
          continue;
        }

        let createdExpenseId: string | undefined;
        try {
          if (item.type === "ADD_EXPENSE") {
            const created = await api.addExpense(
              item.groupId,
              item.payload,
              personId,
              item.nonce
            );
            if (created?._id) {
              createdExpenseId = created._id;
              tempIdMap[item.tempId] = created._id;
            }
          } else if (item.type === "UPDATE_EXPENSE") {
            const realId = resolvedExpenseId ?? item.expenseId;
            await api.updateExpense(
              item.groupId,
              realId,
              item.payload,
              personId,
              item.nonce
            );
          } else if (item.type === "DELETE_EXPENSE") {
            const realId = resolvedExpenseId ?? item.expenseId;
            await api.deleteExpense(
              item.groupId,
              realId,
              personId,
              item.nonce,
              item.expectedVersion
            );
          } else if (item.type === "RECORD_SETTLEMENT") {
            await api.recordSettlement(
              item.groupId,
              item.payload,
              personId,
              item.nonce
            );
          }

          set((s) => ({
            pendingQueue: s.pendingQueue
              .filter((q) => q.id !== item.id)
              .map((q) =>
                createdExpenseId &&
                item.type === "ADD_EXPENSE" &&
                (q.type === "UPDATE_EXPENSE" ||
                  q.type === "DELETE_EXPENSE") &&
                q.expenseId === item.tempId
                  ? { ...q, expenseId: createdExpenseId }
                  : q
              ),
          }));
          touchedGroups.add(item.groupId);
          syncedCount++;
        } catch (err) {
          if (isNetworkError(err) || accountChanged()) {
            break;
          }
          if (err instanceof MissingDeviceKeyError) {
            // Holds the whole queue, this item included, until they sign in here again.
            await get().handleKeyLost();
            break;
          }
          if (revokedReason(err) === DEVICE_LIMIT_REVOKE_REASON) {
            // Signs out and holds the whole queue, this item included.
            await get().handleDeviceRevoked(undefined, true, DEVICE_LIMIT_REVOKE_REASON);
            break;
          }
          // Transient failures: keep the item (and every item after it,
          // preserving FIFO order) and retry on the next flush with the SAME
          // nonce, so nothing is lost or duplicated.
          //  - 429: rate limited
          //  - 401: e.g. clock skew outside the signature window; after 3
          //    consecutive 401s the item goes to conflicts so it can't block
          //    the queue forever
          //  - 409 "already in progress": another tab/request holds the
          //    idempotency lock for this nonce
          if (err instanceof ApiError && err.status === 401) {
            const failures = (item.authFailures ?? 0) + 1;
            if (failures < 3) {
              set((s) => ({
                pendingQueue: s.pendingQueue.map((q) =>
                  q.id === item.id ? { ...q, authFailures: failures } : q
                ),
              }));
              get().pushToast(
                "Sync paused: request was rejected. Check your device clock. Changes are kept and will retry.",
                "error"
              );
              break;
            }
            set((s) => ({
              pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              conflicts: [
                ...s.conflicts,
                buildSyncConflictFromMutation(
                  item,
                  "validation_rejected",
                  err.message,
                  personId,
                  undefined,
                  resolvedExpenseId
                ),
              ],
            }));
            get().pushToast("Sync conflict needs your review", "error");
            continue;
          }
          if (
            err instanceof ApiError &&
            (err.status === 429 ||
              (err.status === 409 && isIdempotencyInProgress(err)))
          ) {
            if (err.status === 429) {
              get().pushToast(
                "Sync paused: too many requests. Changes are kept and will retry shortly.",
                "info"
              );
            }
            break;
          }
          if (
            err instanceof ApiError &&
            (err.status === 400 || err.status === 404 || err.status === 409)
          ) {
            const currentVersion =
              typeof err.data?.currentVersion === "number"
                ? err.data.currentVersion
                : undefined;
            let reason: SyncConflict["reason"] = "validation_rejected";
            if (
              item.type === "UPDATE_EXPENSE" &&
              (err.status === 409 || err.status === 404)
            ) {
              reason =
                err.data?.reason === "deleted"
                  ? "deleted"
                  : err.data?.reason === "version_mismatch"
                  ? "version_mismatch"
                  : "not_found";
            } else if (
              item.type === "DELETE_EXPENSE" &&
              err.status === 409
            ) {
              reason = "version_mismatch";
            }
            const conflict = buildSyncConflictFromMutation(
              item,
              reason,
              err.message,
              personId,
              currentVersion,
              resolvedExpenseId
            );
            set((s) => ({
              pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              conflicts: [...s.conflicts, conflict],
            }));
            get().pushToast("Sync conflict needs your review", "error");
            continue;
          }
          if (err instanceof ApiError && err.status >= 500) {
            break;
          }
          if (isDeviceRevokedError(err)) {
            get().setGroupTokens(item.groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          // Unknown failure: never drop the user's data. 4xx -> review in
          // conflicts; anything else (e.g. IndexedDB DOMException) -> retry later.
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
            set((s) => ({
              pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              conflicts: [
                ...s.conflicts,
                buildSyncConflictFromMutation(
                  item,
                  "validation_rejected",
                  err.message,
                  personId,
                  undefined,
                  resolvedExpenseId
                ),
              ],
            }));
            get().pushToast("Sync conflict needs your review", "error");
            continue;
          }
          break;
        }
      }
    } finally {
      set({ isSyncingQueue: false, syncingGroupIds: [] });
    }

    if (syncedCount > 0) {
      get().pushToast(
        `Synced ${syncedCount} offline ${syncedCount === 1 ? "change" : "changes"}`,
        "success"
      );
      await Promise.all([
        ...Array.from(touchedGroups).map((gid) => invalidateGroupQueries(gid)),
        invalidateUserGroups(get().currentUser?.id),
      ]);
    }
  },

  resolveConflict: async (conflictId, action) => {
    const conflict = get().conflicts.find((c) => c.id === conflictId);
    if (!conflict) return;

    if (action === "discard") {
      set((s) => ({
        conflicts: s.conflicts.filter((c) => c.id !== conflictId),
      }));
      await invalidateGroupQueries(conflict.groupId);
      get().pushToast("Conflict discarded", "info");
      return;
    }

    if (action === "recreate") {
      set((s) => ({
        conflicts: s.conflicts.filter((c) => c.id !== conflictId),
      }));
      if (
        conflict.mutationType === "RECORD_SETTLEMENT" &&
        conflict.settlementTo
      ) {
        await get().recordSettlement({
          groupId: conflict.groupId,
          from: conflict.localPayload.paid_by,
          to: conflict.settlementTo,
          amount: conflict.localPayload.amount,
          note: conflict.settlementNote,
        });
        return;
      }
      await get().addExpense({
        groupId: conflict.groupId,
        title: conflict.localPayload.description,
        amount: conflict.localPayload.amount,
        paidBy: conflict.localPayload.paid_by,
        ...(conflict.localPayload.category
          ? { category: conflict.localPayload.category }
          : {}),
        ...(conflict.localPayload.expenseDate
          ? { expenseDate: conflict.localPayload.expenseDate }
          : {}),
        ...(conflict.localPayload.notes !== undefined
          ? { notes: conflict.localPayload.notes }
          : {}),
        ...(conflict.localPayload.kind
          ? { kind: conflict.localPayload.kind }
          : {}),
        ...(conflict.localPayload.source
          ? { source: conflict.localPayload.source }
          : {}),
        splits: conflict.localPayload.split_details.map((s) => ({
          personId: s.id,
          share: s.share,
        })),
      });
      return;
    }

    if (action === "overwrite") {
      const t = get().tokens[conflict.groupId];
      const personId = t?.personId || get().currentUser?.id;
      if (!t?.keyRegistered || !personId) {
        throw new Error(
          "Group device key is not verified yet. Re-open the invite link before retrying."
        );
      }
      // Creates reuse the original queued nonce: if the first attempt
      // actually landed, the server replays it instead of duplicating.
      const isCreate =
        conflict.mutationType === "RECORD_SETTLEMENT" ||
        conflict.mutationType === "ADD_EXPENSE" ||
        !conflict.expenseId;
      const nonce =
        isCreate && conflict.originalNonce
          ? conflict.originalNonce
          : generateNonce();
      if (
        conflict.mutationType === "RECORD_SETTLEMENT" &&
        conflict.settlementTo
      ) {
        const conflictFrom = conflict.localPayload.paid_by;
        await api.recordSettlement(
          conflict.groupId,
          {
            to: conflict.settlementTo,
            amount: conflict.localPayload.amount,
            note: conflict.settlementNote,
            // Receiver-recorded payments carry the payer explicitly.
            ...(conflictFrom &&
            conflictFrom !== personId &&
            conflict.settlementTo === personId
              ? { from: conflictFrom }
              : {}),
          },
          personId,
          nonce
        );
      } else if (
        conflict.mutationType === "DELETE_EXPENSE" &&
        conflict.expenseId
      ) {
        await api.deleteExpense(
          conflict.groupId,
          conflict.expenseId,
          personId,
          nonce,
          conflict.currentVersion
        );
      } else if (
        conflict.mutationType === "ADD_EXPENSE" ||
        !conflict.expenseId
      ) {
        await api.addExpense(
          conflict.groupId,
          conflict.localPayload,
          personId,
          nonce
        );
      } else {
        await api.updateExpense(
          conflict.groupId,
          conflict.expenseId,
          {
            ...conflict.localPayload,
            expectedVersion: conflict.currentVersion,
          },
          personId,
          nonce
        );
      }
      set((s) => ({
        conflicts: s.conflicts.filter((c) => c.id !== conflictId),
      }));
      await invalidateGroupQueries(conflict.groupId);
      get().pushToast("Retried offline change", "success");
    }
  },
});
