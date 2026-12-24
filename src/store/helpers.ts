import { api, ApiError, type RawPaymentNudge, type RawUserGroup } from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { invalidateGroupQueries, queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { writeGuestSecret } from "@/lib/storageConstants";
import type { Group, GroupTokens, QueuedMutation, SyncConflict } from "@/domain/types";
import type { AppStore, HeldChanges } from "@/store/types";

export function purgeForeignSessionTokens(
  tokens: Record<string, GroupTokens>,
  targetUserId?: string | null
): Record<string, GroupTokens> {
  if (!targetUserId) return {};
  const cleaned: Record<string, GroupTokens> = {};
  for (const [gid, tok] of Object.entries(tokens)) {
    if (tok && tok.personId === targetUserId) {
      cleaned[gid] = tok;
    }
  }
  return cleaned;
}

/** Puts an account's unsynced changes aside before the device limit signs it out here. */
export function holdChanges(s: AppStore, personId: string): Pick<AppStore, "heldChanges"> {
  if (s.pendingQueue.length === 0 && s.conflicts.length === 0) {
    return { heldChanges: s.heldChanges };
  }
  const held = s.heldChanges[personId];
  return {
    heldChanges: {
      ...s.heldChanges,
      [personId]: {
        pendingQueue: [...(held?.pendingQueue ?? []), ...s.pendingQueue],
        conflicts: [...(held?.conflicts ?? []), ...s.conflicts],
      },
    },
  };
}

/** Gives the signed-in account its held changes for a group this device can write to again. */
export function restoreHeldChanges(s: AppStore, groupId: string): Partial<AppStore> {
  const personId = s.currentUser?.id;
  const held = personId ? s.heldChanges[personId] : undefined;
  if (!personId || !held) return {};
  const pick = (mine: boolean): HeldChanges => ({
    pendingQueue: held.pendingQueue.filter((q) => (q.groupId === groupId) === mine),
    conflicts: held.conflicts.filter((c) => (c.groupId === groupId) === mine),
  });
  const back = pick(true);
  const left = pick(false);
  const heldChanges = { ...s.heldChanges, [personId]: left };
  if (left.pendingQueue.length === 0 && left.conflicts.length === 0) {
    delete heldChanges[personId];
  }
  return {
    pendingQueue: [...s.pendingQueue, ...back.pendingQueue],
    conflicts: [...s.conflicts, ...back.conflicts],
    heldChanges,
  };
}

export function removedDeviceMessage(label: string): string {
  return `Device limit reached. ${label} was signed out.`;
}

export function omitGroupSecret(tok: GroupTokens): GroupTokens {
  if (!("groupSecret" in tok)) return tok;
  const copy = { ...tok };
  delete copy.groupSecret;
  return copy;
}

export function sanitizeTokensForPersist(
  tokens: Record<string, GroupTokens>
): Record<string, GroupTokens> {
  const cleaned: Record<string, GroupTokens> = {};
  for (const [gid, tok] of Object.entries(tokens)) {
    if (!tok) continue;
    if (!tok.keyRegistered && tok.groupSecret) {
      writeGuestSecret(gid, tok.groupSecret);
    }
    cleaned[gid] = omitGroupSecret(tok);
  }
  return cleaned;
}

export function isTokenForUser(
  t: GroupTokens | undefined,
  personId?: string | null,
  requireKey = false
): boolean {
  if (!t || !personId) return false;
  if (t.personId !== personId) return false;
  if (requireKey) return !!t.keyRegistered;
  return !!t.keyRegistered || !!t.groupSecret;
}

export function hasTrustedAccountToken(
  tokens: Record<string, GroupTokens>,
  personId?: string | null,
  accountKeyReady = false,
  accountKeyTrusted = false
): boolean {
  if (!personId) return false;
  const userRegistered = Object.values(tokens).filter(
    (t) => t.personId === personId && !!t.keyRegistered
  );
  if (userRegistered.some((t) => t.trustedForAccount !== false)) {
    return true;
  }
  if (userRegistered.length === 0 && accountKeyReady && accountKeyTrusted) {
    return true;
  }
  return false;
}

export function getActiveVerifiedToken(
  groups: Group[],
  tokens: Record<string, GroupTokens>,
  personId?: string | null
): [string, GroupTokens] | undefined {
  if (!personId) return undefined;
  const activeIds = new Set(groups.map((g) => g.id));
  return Object.entries(tokens).find(
    ([gid, t]) =>
      activeIds.has(gid) && !!t.keyRegistered && t.personId === personId
  );
}


export function isNetworkError(err: unknown): boolean {
  if (!navigator.onLine) return true;
  return err instanceof TypeError;
}

export function getCachedUserGroups(userId: string): RawUserGroup[] {
  return (
    queryClient.getQueryData<RawUserGroup[]>(queryKeys.userGroups(userId)) ?? []
  );
}

/**
 * After the current user pays `creditorId` in `groupId`, mark that person's
 * unread payment reminders for the group as read (change notices stay). Reminders are cleared only
 * once a settlement is recorded (or queued), never just for opening the sheet.
 */
export function clearRemindersSettledBy(
  userId: string | undefined,
  groupId: string,
  creditorId: string,
  markRead: (nudgeId: string) => Promise<void>
): void {
  if (!userId) return;
  const cached = queryClient.getQueryData<unknown>(queryKeys.userNudges(userId));
  if (!Array.isArray(cached)) return;
  const idOf = (v: unknown): string =>
    typeof v === "string"
      ? v
      : v && typeof v === "object" && typeof (v as { _id?: unknown })._id === "string"
        ? (v as { _id: string })._id
        : "";
  for (const n of cached as RawPaymentNudge[]) {
    if (
      n &&
      !n.readAt &&
      !n.kind &&
      idOf(n.group) === groupId &&
      idOf(n.from) === creditorId &&
      idOf(n.to) === userId
    ) {
      void markRead(n._id);
    }
  }
}


/**
 * Confirm / reject / cancel a pending settlement. These change who-owes-whom, so they are
 * online-only (never queued): offline attempts show an error toast instead.
 */
export async function respondToSettlement(
  get: () => AppStore,
  groupId: string,
  settlementId: string,
  action: "confirm" | "reject" | "cancel",
  reason?: string
): Promise<boolean> {
  const st = get();
  const verb =
    action === "confirm" ? "confirm" : action === "reject" ? "reject" : "cancel";
  if (!navigator.onLine) {
    st.pushToast(`You're offline. Reconnect to ${verb} this payment.`, "error");
    return false;
  }
  const t = st.tokens[groupId];
  const personId = t?.personId || st.currentUser?.id;
  if (!t?.keyRegistered || !personId) {
    st.pushToast("Please join the group first.", "error");
    return false;
  }
  try {
    const nonce = generateNonce();
    if (action === "confirm") {
      await api.confirmSettlement(groupId, settlementId, personId, nonce);
    } else if (action === "reject") {
      await api.rejectSettlement(
        groupId,
        settlementId,
        reason?.trim() ? { reason: reason.trim() } : {},
        personId,
        nonce
      );
    } else {
      // DELETE on a pending settlement cancels it server-side (no balance change).
      await api.voidSettlement(groupId, settlementId, personId, nonce);
    }
    await invalidateGroupQueries(groupId);
    get().pushToast(
        action === "confirm"
          ? "Payment confirmed"
          : action === "reject"
            ? "Payment rejected"
            : "Payment cancelled",
        action === "confirm" ? "success" : "info"
      );
    return true;
  } catch (err) {
    const message =
      err instanceof ApiError && typeof err.data?.message === "string"
        ? err.data.message
        : err instanceof Error
          ? err.message
          : `Could not ${verb} this payment.`;
    // 409 = balances moved / already resolved elsewhere: refresh so the UI shows the truth.
    if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
      void invalidateGroupQueries(groupId);
    }
    get().pushToast(
      isNetworkError(err)
        ? `You're offline. Reconnect to ${verb} this payment.`
        : message,
      "error"
    );
    return false;
  }
}

export function isIdempotencyInProgress(err: ApiError): boolean {
  const msg =
    typeof err.data?.message === "string" ? err.data.message : err.message;
  return /already in progress/i.test(msg ?? "");
}

export function buildSyncConflictFromMutation(
  item: QueuedMutation,
  reason: SyncConflict["reason"],
  message: string,
  personId?: string,
  currentVersion?: number,
  resolvedExpenseId?: string
): SyncConflict {
  const createdAt = new Date().toISOString();
  if (item.type === "RECORD_SETTLEMENT") {
    return {
      id: uid("cnf"),
      mutationType: "RECORD_SETTLEMENT",
      groupId: item.groupId,
      settlementTo: item.payload.to,
      settlementNote: item.payload.note,
      reason,
      message,
      localPayload: {
        description: item.payload.note
          ? `Settlement (${item.payload.note})`
          : "Settlement",
        amount: item.payload.amount,
        paid_by: item.from || personId || "",
        split_details: [{ id: item.payload.to, share: item.payload.amount }],
      },
      originalNonce: item.nonce,
      createdAt,
    };
  }
  if (item.type === "DELETE_EXPENSE") {
    return {
      id: uid("cnf"),
      mutationType: "DELETE_EXPENSE",
      groupId: item.groupId,
      expenseId: resolvedExpenseId ?? item.expenseId,
      reason,
      message,
      localPayload: {
        description: "Delete expense",
        amount: 0,
        paid_by: personId || "",
        split_details: [],
      },
      currentVersion: currentVersion ?? item.expectedVersion,
      createdAt,
    };
  }
  return {
    id: uid("cnf"),
    mutationType: item.type,
    groupId: item.groupId,
    expenseId:
      item.type === "UPDATE_EXPENSE"
        ? resolvedExpenseId ?? item.expenseId
        : undefined,
    reason,
    message,
    localPayload: {
      description: item.payload.description,
      amount: item.payload.amount,
      paid_by: item.payload.paid_by,
      ...(item.payload.category ? { category: item.payload.category } : {}),
      ...(item.payload.expenseDate
        ? { expenseDate: item.payload.expenseDate }
        : {}),
      ...(item.payload.notes !== undefined ? { notes: item.payload.notes } : {}),
      ...(item.payload.kind ? { kind: item.payload.kind } : {}),
      ...(item.payload.source ? { source: item.payload.source } : {}),
      split_details: item.payload.split_details,
    },
    currentVersion,
    ...(item.type === "ADD_EXPENSE" ? { originalNonce: item.nonce } : {}),
    createdAt,
  };
}

export const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const PAIRING_LINK_TTL_MS = 5 * 60 * 1000;

export const RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE =
  "Verify this device to change your name.";
