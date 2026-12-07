import { api, ApiError } from "@/core/apiClient";
import { generateNonce } from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import type { StateCreator } from "zustand";
import { isNetworkError } from "@/core/store/helpers";
import type { AppStore, NudgesSlice } from "@/core/store/types";

let nudgeReadFlush: Promise<void> | null = null;
let nudgeReadFlushAgain = false;

export const createNudgesSlice: StateCreator<
  AppStore,
  [["zustand/persist", unknown]],
  [],
  NudgesSlice
> = (set, get) => ({
  pendingNudgeReads: [],
  sentNudgeCooldowns: {},
  sendNudge: async (groupId, { to, message }) => {
    if (!navigator.onLine) {
      get().pushToast(
        "You are offline — reconnect to send a payment reminder.",
        "error"
      );
      return false;
    }
    const t = get().tokens[groupId];
    const personId = t?.personId || get().currentUser?.id;
    if (!t?.keyRegistered || !personId) {
      get().pushToast(
        "Join the group first before sending reminders.",
        "error"
      );
      return false;
    }
    const cooldownKey = `${groupId}:${to}`;
    try {
      await api.sendNudge(
        groupId,
        { to, ...(message?.trim() ? { message: message.trim() } : {}) },
        personId,
        generateNonce()
      );
      set((s) => ({
        sentNudgeCooldowns: {
          ...s.sentNudgeCooldowns,
          [cooldownKey]: Date.now(),
        },
      }));
      get().pushToast("Reminder sent", "success");
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        set((s) => ({
          sentNudgeCooldowns: {
            ...s.sentNudgeCooldowns,
            [cooldownKey]: Date.now(),
          },
        }));
        const rawServerMsg =
          typeof err.data?.message === "string" && /24/i.test(err.data.message)
            ? err.data.message
            : "Reminder already sent — you can remind once every 24 hours.";
        get().pushToast(rawServerMsg, "error");
        return false;
      }
      get().pushToast(
        err instanceof Error ? err.message : "Could not send reminder",
        "error"
      );
      return false;
    }
  },

  markNudgeRead: async (nudgeId) => {
    const user = get().currentUser;
    if (!user) return;
    const nowIso = new Date().toISOString();
    queryClient.setQueryData(
      queryKeys.userNudges(user.id),
      (prev: unknown) => {
        if (!Array.isArray(prev)) return prev;
        return prev.map((n: Record<string, unknown>) =>
          n && (n._id === nudgeId || n.id === nudgeId)
            ? { ...n, readAt: (n.readAt as string | null) ?? nowIso }
            : n
        );
      }
    );
    set((s) =>
      s.pendingNudgeReads.includes(nudgeId)
        ? s
        : { pendingNudgeReads: [...s.pendingNudgeReads, nudgeId] }
    );
    if (!navigator.onLine) return;
    await get().flushNudgeReads();
  },

  flushNudgeReads: async () => {
    // One flush at a time; a request that arrives mid-flush is picked up
    // by the running loop instead of sending the same ids twice.
    if (nudgeReadFlush) {
      nudgeReadFlushAgain = true;
      return nudgeReadFlush;
    }
    const flushOnce = async () => {
      const user = get().currentUser;
      if (!user || !navigator.onLine) return;
      const ids = [...get().pendingNudgeReads];
      if (ids.length === 0) return;
      let changed = false;
      for (const id of ids) {
        try {
          await api.markNudgeRead(id, user.id, generateNonce());
        } catch (err) {
          // Network trouble: keep it queued for the next reconnect. Any
          // other error (reminder deleted, not ours) won't succeed on retry.
          if (isNetworkError(err)) continue;
        }
        changed = true;
        set((s) => ({
          pendingNudgeReads: s.pendingNudgeReads.filter((x) => x !== id),
        }));
      }
      if (changed && get().currentUser?.id === user.id) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.userNudges(user.id),
          exact: true,
        });
      }
    };
    nudgeReadFlush = (async () => {
      try {
        do {
          nudgeReadFlushAgain = false;
          await flushOnce();
        } while (nudgeReadFlushAgain);
      } finally {
        nudgeReadFlush = null;
      }
    })();
    return nudgeReadFlush;
  },
});
