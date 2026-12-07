import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { migratePersistedStore, STORE_PERSIST_VERSION } from "@/core/persistMigrations";
import {
  api,
  ApiError,
  unwrapPaginated,
  type PaginatedResponse,
  type RawExpense,
  type RawGroupDetail,
  type RawPaymentNudge,
  type RawUserGroup,
} from "@/core/apiClient";
import { inferCategory } from "@/core/categories";
import { copyToClipboard } from "@/core/clipboard";
import { formatLinkExpiry } from "@/core/inviteExpiry";
import { resolveTemplateInrSplits } from "@/core/ledger";
import {
  bindAccountKeyToGroup,
  clearAllDeviceKeys,
  exportAccountPublicKeyJwk,
  generateNonce,
  getAccountKeyKid,
  getCurrentGroupKeyKid,
  getDeviceLabel,
  hasAccountKey,
  prepareGroupKeyForRegistration,
  syncGroupKeyToAccount,
} from "@/core/deviceAuth";
import {
  clearPersistedQueryCache,
  invalidateGroupQueries,
  invalidateUserGroups,
  queryClient,
} from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import {
  clearDraft,
  clearGuestSecret,
  readGuestSecret,
  STORAGE_KEYS,
  writeGuestSecret,
} from "@/core/storageConstants";
import type {
  ExpenseCategory,
  ExpenseKind,
  ExpenseSource,
  Group,
  GroupTokens,
  IncomingApprovalRequest,
  LinkedDevice,
  NavSection,
  Person,
  QueuedMutation,
  RecurringTemplate,
  SplitMethod,
  SyncConflict,
  TemplateCadence,
  ToastMessage,
} from "@/core/types";

export { inferCategory };
export type { NavSection };

export interface PendingApproval {
  requestId: string;
  code: string;
  pollToken?: string;
}

export type ApprovalStatus = "waiting" | "expired" | "denied" | "no_device";

export type IncomingApproval = IncomingApprovalRequest;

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

function omitGroupSecret(tok: GroupTokens): GroupTokens {
  if (!("groupSecret" in tok)) return tok;
  const copy = { ...tok };
  delete copy.groupSecret;
  return copy;
}

function sanitizeTokensForPersist(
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

let nudgeReadFlush: Promise<void> | null = null;
let nudgeReadFlushAgain = false;

function isNetworkError(err: unknown): boolean {
  if (!navigator.onLine) return true;
  return err instanceof TypeError;
}

function getCachedUserGroups(userId: string): RawUserGroup[] {
  return (
    queryClient.getQueryData<RawUserGroup[]>(queryKeys.userGroups(userId)) ?? []
  );
}

/**
 * After the current user pays `creditorId` in `groupId`, mark that person's
 * unread payment reminders for the group as read. Reminders are cleared only
 * once a settlement is recorded (or queued), never just for opening the sheet.
 */
function clearRemindersSettledBy(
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
async function respondToSettlement(
  groupId: string,
  settlementId: string,
  action: "confirm" | "reject" | "cancel",
  reason?: string
): Promise<boolean> {
  const st = useAppStore.getState();
  const verb =
    action === "confirm" ? "confirm" : action === "reject" ? "reject" : "cancel";
  if (!navigator.onLine) {
    st.pushToast(`You're offline — reconnect to ${verb} this payment.`, "error");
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
    useAppStore
      .getState()
      .pushToast(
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
    useAppStore.getState().pushToast(
      isNetworkError(err)
        ? `You're offline — reconnect to ${verb} this payment.`
        : message,
      "error"
    );
    return false;
  }
}

const MAX_VISIBLE_TOASTS = 4;

function isIdempotencyInProgress(err: ApiError): boolean {
  const msg =
    typeof err.data?.message === "string" ? err.data.message : err.message;
  return /already in progress/i.test(msg ?? "");
}

function buildSyncConflictFromMutation(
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

export type SignOutOptions =
  | {
      mode: "full";
      /** Human-readable ways back in, e.g. ["a passkey", "a backup code"]. */
      waysBackIn: string[];
    }
  | { mode: "no_recovery" }
  | { mode: "unavailable"; reason: "offline" | "limited" | "error" };

export interface AppStore {
  currentUser: Person | null;
  accountKeyTrusted: boolean;
  accountKeyOwnerEmail: string | null;
  tokens: Record<string, GroupTokens>;
  pendingQueue: QueuedMutation[];
  /**
   * Reminder ids marked read locally but not yet confirmed by the server
   * (offline, or the request failed on the network). Persisted so a reload or
   * refetch doesn't resurrect a reminder the user already settled/dismissed.
   */
  pendingNudgeReads: string[];
  conflicts: SyncConflict[];

  activeNav: NavSection;
  activeGroupId: string | null;
  simplifyDebts: boolean;
  isSyncingQueue: boolean;
  syncingGroupIds: string[];
  isOnline: boolean;
  toasts: ToastMessage[];
  sentNudgeCooldowns: Record<string, number>;

  pendingApprovalRequest: PendingApproval | null;
  approvalStatus: ApprovalStatus | null;
  accountPairingCache: {
    userId: string;
    url: string;
    expiresAt: number;
  } | null;

  setActiveNav: (nav: NavSection, groupId?: string | null) => void;
  setOnlineStatus: (online: boolean) => void;
  toggleSimplifyDebts: () => void;

  loginUser: (name: string, email: string) => Promise<void>;
  renameCurrentUser: (name: string) => Promise<void>;
  logoutUser: () => Promise<void>;
  switchAccountCleanly: () => Promise<void>;
  setGroupTokens: (groupId: string, tokens: Partial<GroupTokens>) => void;
  pruneRemovedGroupTokens: (serverGroupIds: string[]) => void;

  flushQueue: () => Promise<void>;
  /** Internal: flush body, run while holding the cross-tab queue lock. */
  _flushQueueLocked: () => Promise<void>;
  openInviteGroup: (
    groupId: string,
    groupSecret?: string,
    claimToken?: string,
    linkToken?: string
  ) => Promise<boolean>;
  joinGroupViaInvite: (
    groupId: string,
    name: string,
    email: string
  ) => Promise<void>;

  addExpense: (payload: {
    groupId: string;
    title: string;
    amount: number;
    paidBy: string;
    category?: ExpenseCategory;
    expenseDate?: string;
    notes?: string;
    kind?: ExpenseKind;
    source?: ExpenseSource;
    splits: { personId: string; share: number }[];
  }) => Promise<void>;

  updateExpense: (
    groupId: string,
    expenseId: string,
    payload: {
      title: string;
      amount: number;
      paidBy: string;
      category?: ExpenseCategory;
      expenseDate?: string;
      notes?: string;
      kind?: ExpenseKind;
      source?: ExpenseSource;
      splits: { personId: string; share: number }[];
    }
  ) => Promise<void>;

  deleteExpense: (groupId: string, expenseId: string) => Promise<void>;
  disputeExpense: (
    groupId: string,
    expenseId: string,
    reason: string
  ) => Promise<void>;
  clearExpenseDispute: (groupId: string, expenseId: string) => Promise<void>;
  /** Named payer confirms a pending expense (last confirmation applies balances). Online only. */
  confirmExpense: (
    groupId: string,
    expenseId: string,
    expectedVersion?: number
  ) => Promise<void>;
  /** Named payer rejects a pending expense; it never affects balances. Online only. */
  rejectExpense: (
    groupId: string,
    expenseId: string,
    reason?: string,
    expectedVersion?: number
  ) => Promise<void>;

  /**
   * Payer-recorded (`from` = you) → "pending" until the receiver confirms.
   * Receiver-recorded (`to` = you, "payment received") → "confirmed" at once.
   * "queued" when saved offline for later sync.
   */
  recordSettlement: (payload: {
    groupId: string;
    from: string;
    to: string;
    amount: number;
    note?: string;
    /** Display name of the counterparty, used in the success toast. */
    counterpartyName?: string;
  }) => Promise<"pending" | "confirmed" | "queued" | void>;

  voidSettlement: (groupId: string, settlementId: string) => Promise<void>;
  /** Receiver confirms a pending settlement. Online only; resolves false on failure (toast shown). */
  confirmSettlement: (groupId: string, settlementId: string) => Promise<boolean>;
  /** Receiver rejects a pending settlement. Online only; resolves false on failure (toast shown). */
  rejectSettlement: (
    groupId: string,
    settlementId: string,
    reason?: string
  ) => Promise<boolean>;
  /** Payer withdraws their own pending settlement. Online only; resolves false on failure. */
  cancelSettlement: (groupId: string, settlementId: string) => Promise<boolean>;
  transferOwnership: (groupId: string, newOwnerId: string) => Promise<void>;
  updateGroup: (
    groupId: string,
    payload: {
      name?: string;
      category?: string;
      kittyEnabled?: boolean;
      kittyHolder?: string | null;
    }
  ) => Promise<void>;
  archiveGroup: (groupId: string, archived: boolean) => Promise<void>;
  leaveGroup: (groupId: string) => Promise<void>;
  updateMyUpiId: (upiId: string | null) => Promise<void>;

  sendNudge: (
    groupId: string,
    payload: { to: string; message?: string }
  ) => Promise<boolean>;
  markNudgeRead: (nudgeId: string) => Promise<void>;
  flushNudgeReads: () => Promise<void>;

  createGroupTemplate: (
    groupId: string,
    payload: {
      title: string;
      amount: number;
      paidBy?: string;
      category?: ExpenseCategory;
      notes?: string;
      splitMethod?: SplitMethod;
      splits: { personId: string; share: number }[];
      cadence?: TemplateCadence;
      dayOfMonth?: number;
      nextDueDate?: string;
    }
  ) => Promise<void>;
  updateGroupTemplate: (
    groupId: string,
    templateId: string,
    action: "advance" | "pause" | "resume"
  ) => Promise<void>;
  deleteGroupTemplate: (groupId: string, templateId: string) => Promise<void>;
  postRecurringTemplate: (
    groupId: string,
    template: RecurringTemplate
  ) => Promise<void>;

  exportMyData: () => Promise<void>;
  deleteMyAccount: (payload: {
    confirmEmail: string;
    confirmUnsettled?: boolean;
  }) => Promise<void>;

  createGroup: (payload: {
    name: string;
    category: string;
    members: { name: string; email: string }[];
  }) => Promise<string>;

  addFriend: (name: string, email: string) => Promise<void>;
  ensureDirectGroup: (friendId: string, friendHint?: Person) => Promise<string>;
  addMemberToGroup: (
    groupId: string,
    name: string,
    email: string
  ) => Promise<void>;
  resolveConflict: (
    conflictId: string,
    action: "recreate" | "overwrite" | "discard"
  ) => Promise<void>;
  fetchInviteLink: (groupId: string) => Promise<string>;
  /** Expiry (ISO) of the cached group invite link, when the server reported one. */
  getInviteExpiry: (groupId: string) => string | null;
  /** Issues + copies a fresh personal claim link for an unclaimed member. Returns its expiry. */
  sendMemberInvite: (
    groupId: string,
    targetPersonId: string,
    targetName: string
  ) => Promise<{ copied: boolean; expiresAt: string | null; issued: boolean }>;
  rotateInviteLink: (groupId: string) => Promise<string>;
  generateDeviceLinkUrl: (groupId: string) => Promise<string>;
  fetchMyDevices: (groupId: string) => Promise<LinkedDevice[]>;
  revokeDevice: (groupId: string, kid: string) => Promise<void>;
  generateMemberRecoveryUrl: (
    groupId: string,
    targetPersonId: string
  ) => Promise<string>;
  kickMember: (groupId: string, targetPersonId: string) => Promise<void>;
  fetchAccountDevices: () => Promise<LinkedDevice[]>;
  revokeAccountDevice: (kid: string) => Promise<void>;
  unlockWithLinkUrl: (rawUrl: string) => Promise<void>;
  dismissOutgoingApproval: () => void;
  resendOutgoingApproval: () => Promise<void>;
  pollOutgoingApproval: () => Promise<void>;
  applyApprovedGroups: (
    groups: { groupId: string; groupSecret: string }[],
    approvedPersonId?: string
  ) => Promise<void>;
  handleApprovalOutcome: (status: "denied" | "expired") => void;
  setIncomingApprovals: (list: IncomingApproval[], replay?: boolean) => void;
  checkIncomingApprovals: () => Promise<void>;
  respondIncomingApproval: (
    requestId: string,
    action: "approve" | "deny",
    code?: string
  ) => Promise<void>;
  handleDeviceRevoked: (revokedKid?: string, force?: boolean) => Promise<void>;
  handleAccountDeleted: () => Promise<void>;
  handleGroupKicked: (groupId: string) => void;
  generateAccountLinkUrl: () => Promise<string>;
  /**
   * Decides whether this device can be fully signed out: only when the user has
   * another way back in (another trusted device, a passkey, or backup codes).
   */
  getSignOutOptions: () => Promise<SignOutOptions>;
  /** Fully signs this device out: revokes its key server-side and wipes it locally. */
  signOutDevice: () => Promise<void>;
  /** Kills the live pairing link on the server (best effort) and locally. */
  cancelAccountPairingLink: () => Promise<void>;
  fetchAccountPairingLink: (
    forceRefresh?: boolean
  ) => Promise<{ url: string; expiresAt: number }>;
  completeAccountLink: (accountLinkToken: string) => Promise<void>;
  hydrateRecoveredSession: (payload: {
    person: { _id: string; name: string; email: string };
    groups: { groupId: string; groupSecret: string }[];
    toastMessage?: string;
  }) => Promise<void>;

  pushToast: (message: string, type?: ToastMessage["type"]) => void;
  dismissToast: (id: string) => void;
}

const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const PAIRING_LINK_TTL_MS = 5 * 60 * 1000;

export const RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE =
  "Verify this device to change your name.";

const directGroupInFlight = new Map<string, Promise<string>>();
let pairingInFlight: {
  userId: string;
  seq: number;
  promise: Promise<{ url: string; expiresAt: number }>;
} | null = null;
let pairingRequestSeq = 0;

function clearPairingInFlight() {
  pairingInFlight = null;
  pairingRequestSeq += 1;
}

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      currentUser: null,
      accountKeyTrusted: false,
      accountKeyOwnerEmail: null,
      tokens: {},
      pendingQueue: [],
      pendingNudgeReads: [],
      conflicts: [],

      activeNav: "dashboard",
      activeGroupId: null,
      simplifyDebts: true,
      isSyncingQueue: false,
      syncingGroupIds: [],
      isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
      toasts: [],
      sentNudgeCooldowns: {},
      pendingApprovalRequest: null,
      approvalStatus: null,
      accountPairingCache: null,

      setActiveNav: (nav, groupId = null) =>
        set({ activeNav: nav, activeGroupId: groupId }),

      setOnlineStatus: (online) => {
        const wasOffline = !get().isOnline;
        set({ isOnline: online });
        if (online) {
          if (wasOffline) {
            get().pushToast("Back online — syncing changes...", "info");
          }
          if (wasOffline || get().pendingQueue.length > 0) {
            void get().flushQueue();
          }
        } else if (!wasOffline) {
          get().pushToast("You are offline — changes will queue locally", "info");
        }
      },

      toggleSimplifyDebts: () =>
        set((s) => ({ simplifyDebts: !s.simplifyDebts })),

      setGroupTokens: (groupId, patch) =>
        set((s) => {
          const prev = s.tokens[groupId] ?? {
            keyRegistered: false,
          };
          const keyRegistered =
            patch.keyRegistered ?? prev.keyRegistered ?? false;
          const trustedForAccount =
            patch.trustedForAccount ?? prev.trustedForAccount;
          const personId = patch.personId ?? prev.personId;

          if (keyRegistered) {
            clearGuestSecret(groupId);
            return {
              tokens: {
                ...s.tokens,
                [groupId]: {
                  keyRegistered: true,
                  ...(personId !== undefined ? { personId } : {}),
                  ...(trustedForAccount !== undefined
                    ? { trustedForAccount }
                    : {}),
                },
              },
            };
          }

          const nextSecret =
            patch.groupSecret ?? prev.groupSecret ?? readGuestSecret(groupId);
          if (nextSecret) {
            writeGuestSecret(groupId, nextSecret);
          }
          return {
            tokens: {
              ...s.tokens,
              [groupId]: {
                ...(nextSecret ? { groupSecret: nextSecret } : {}),
                keyRegistered: false,
                ...(personId !== undefined ? { personId } : {}),
                ...(trustedForAccount !== undefined
                  ? { trustedForAccount }
                  : {}),
              },
            },
          };
        }),

      pruneRemovedGroupTokens: (serverGroupIds) => {
        const userId = get().currentUser?.id;
        if (!userId) return;
        const serverSet = new Set(serverGroupIds);
        const curTokens = get().tokens;
        const removedIds: string[] = [];
        for (const [gid, tok] of Object.entries(curTokens)) {
          if (isTokenForUser(tok, userId, true) && !serverSet.has(gid)) {
            removedIds.push(gid);
          }
        }
        const curState = get();
        const kickedActive =
          curState.activeNav === "group" &&
          !!curState.activeGroupId &&
          removedIds.includes(curState.activeGroupId);

        if (removedIds.length === 0 && !kickedActive) return;

        set((s) => {
          const nextTokens = { ...s.tokens };
          for (const rid of removedIds) {
            delete nextTokens[rid];
          }
          return {
            tokens: nextTokens,
            ...(kickedActive
              ? { activeNav: "dashboard" as const, activeGroupId: null }
              : {}),
          };
        });
        for (const rid of removedIds) {
          queryClient.removeQueries({ queryKey: ["group", rid] });
        }
      },

      loginUser: async (name, email) => {
        const prevUser = get().currentUser;
        const prevUserId = prevUser?.id;
        const normalizedEmail = email.trim().toLowerCase();
        const ownerEmail =
          prevUser?.email?.trim().toLowerCase() ??
          get().accountKeyOwnerEmail?.trim().toLowerCase() ??
          null;
        const isSwitchingDifferentAccount =
          !!ownerEmail && ownerEmail !== normalizedEmail;
        const isOrphanedUnknownKey =
          !ownerEmail &&
          !prevUser &&
          Object.keys(get().tokens).length === 0 &&
          (await hasAccountKey());

        if (isSwitchingDifferentAccount || isOrphanedUnknownKey) {
          await get().switchAccountCleanly();
        }

        const pubJwk = await exportAccountPublicKeyJwk();
        const label = getDeviceLabel();
        const u = await api.createOrFindUser(
          name.trim(),
          email.trim(),
          pubJwk,
          label
        );
        // POST /users only returns {_id,name,email} when this device's key was
        // attached (new account). For an existing account it returns just
        // `{ keyRegistered: false }`, so the personId is learned later from the
        // approval response. Until then, reuse the id this browser already knew
        // for the SAME email (never another account's), else leave it empty.
        const prevSameEmail =
          !!prevUser &&
          prevUser.email.trim().toLowerCase() === normalizedEmail;
        const resolvedId = u.keyRegistered
          ? u._id
          : prevSameEmail && prevUser
            ? prevUser.id
            : "";
        const resolvedName = u.keyRegistered
          ? u.name
          : prevSameEmail && prevUser
            ? prevUser.name
            : name.trim();
        const resolvedEmail = u.keyRegistered ? u.email : normalizedEmail;
        const switchedAccount = !!prevUserId && prevUserId !== resolvedId;
        if (switchedAccount) {
          await clearPersistedQueryCache();
          clearPairingInFlight();
        }
        // Unknown id (pending approval): keep tokens as-is; foreign ones are
        // purged in applyApprovedGroups once the real personId is known.
        const scopedTokens = resolvedId
          ? purgeForeignSessionTokens(get().tokens, resolvedId)
          : get().tokens;
        const hasExistingTrustedToken =
          !!resolvedId &&
          Object.values(scopedTokens).some(
            (t) =>
              t.personId === resolvedId &&
              !!t.keyRegistered &&
              t.trustedForAccount !== false
          );
        set((s) => ({
          currentUser: {
            id: resolvedId,
            name: resolvedName,
            email: resolvedEmail,
            ...(u.keyRegistered && u.upiId !== undefined
              ? { upiId: u.upiId }
              : prevSameEmail && prevUser?.upiId !== undefined
                ? { upiId: prevUser.upiId }
                : {}),
          },
          accountKeyTrusted: !!u.keyRegistered || hasExistingTrustedToken,
          accountKeyOwnerEmail: resolvedEmail.trim().toLowerCase(),
          tokens: scopedTokens,
          ...(s.accountPairingCache && s.accountPairingCache.userId !== resolvedId
            ? { accountPairingCache: null }
            : {}),
          ...(switchedAccount
            ? {
                pendingQueue: [],
                pendingNudgeReads: [],
                conflicts: [],
                pendingApprovalRequest: null,
                approvalStatus: null,
                accountPairingCache: null,
                sentNudgeCooldowns: {},
                activeNav: "dashboard" as const,
                activeGroupId: null,
              }
            : {}),
        }));
        get().pushToast(`Signed in as ${resolvedName}`, "success");

        if (u.keyRegistered) {
          try {
            await queryClient.fetchQuery({
              queryKey: queryKeys.userGroups(u._id),
              queryFn: () => api.getUserGroups(u._id, generateNonce()),
            });
          } catch {
            // Non-blocking
          }
          set({
            pendingApprovalRequest: null,
            approvalStatus: null,
          });
          return;
        }

        try {
          const res = await api.requestDeviceApproval(resolvedEmail, pubJwk, label);
          if (res.requiresApproval && res.requestId && res.code) {
            set({
              accountKeyTrusted: false,
              pendingApprovalRequest: {
                requestId: res.requestId,
                code: res.code,
                pollToken: res.pollToken,
              },
              approvalStatus: "waiting",
            });
          } else if (res.alreadyRegistered) {
            const knownId = res.personId || get().currentUser?.id || "";
            set((s) => ({
              accountKeyTrusted: true,
              accountKeyOwnerEmail:
                s.currentUser?.email?.trim().toLowerCase() ?? null,
              ...(s.currentUser && knownId && s.currentUser.id !== knownId
                ? {
                    currentUser: { ...s.currentUser, id: knownId },
                    tokens: purgeForeignSessionTokens(s.tokens, knownId),
                  }
                : {}),
            }));
            if (knownId) {
              await queryClient.fetchQuery({
                queryKey: queryKeys.userGroups(knownId),
                queryFn: () => api.getUserGroups(knownId, generateNonce()),
              });
            }
          } else if (res.hasRegisteredDevices === false) {
            set({
              accountKeyTrusted: false,
              pendingApprovalRequest: null,
              approvalStatus: "no_device",
            });
          }
        } catch {
          // Non-blocking: never fail sign-in if approval request fails
        }
      },

      renameCurrentUser: async (name) => {
        const user = get().currentUser;
        if (!user) return;
        const rawGroups = getCachedUserGroups(user.id);
        const mappedGroups: Group[] = rawGroups.map((g) => ({
          id: g._id,
          name: g.name,
          category: g.category || "trip",
          memberIds: g.members.map((m) => m._id),
        }));
        // Person.name is account-wide, so the backend requires an account-trusted key
        // (group-only claim/recovery keys get 403). Never sign the rename with one.
        const tokens = get().tokens;
        if (
          !hasTrustedAccountToken(tokens, user.id, true, get().accountKeyTrusted)
        ) {
          get().pushToast(RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE, "error");
          return;
        }
        const trustedTokens: Record<string, GroupTokens> = {};
        for (const [gid, tok] of Object.entries(tokens)) {
          if (tok && tok.trustedForAccount !== false) trustedTokens[gid] = tok;
        }
        const entry = getActiveVerifiedToken(
          mappedGroups,
          trustedTokens,
          user.id
        );
        if (!entry) {
          get().pushToast(
            "Join or create a group first before updating your name.",
            "error"
          );
          return;
        }
        const [groupId, t] = entry;
        const personId = t.personId || user.id;
        const updated = await api.updateMyName(
          groupId,
          name.trim(),
          personId,
          generateNonce()
        );
        set((s) => ({
          currentUser: s.currentUser
            ? { ...s.currentUser, name: updated.name }
            : null,
        }));
        await Promise.all([
          invalidateUserGroups(user.id),
          invalidateGroupQueries(groupId),
        ]);
        get().pushToast(`Name updated to ${updated.name}`, "success");
      },

      logoutUser: async () => {
        clearPairingInFlight();
        set((s) => {
          const retainedTokens: Record<string, GroupTokens> = {};
          for (const [gid, tok] of Object.entries(s.tokens)) {
            if (tok && tok.keyRegistered && tok.personId) {
              retainedTokens[gid] = tok;
            }
          }
          const preservedOwnerEmail =
            s.currentUser?.email?.trim().toLowerCase() ??
            s.accountKeyOwnerEmail ??
            null;
          return {
            currentUser: null,
            accountKeyTrusted: false,
            accountKeyOwnerEmail: preservedOwnerEmail,
            tokens: retainedTokens,
            pendingQueue: [],
            pendingNudgeReads: [],
            conflicts: [],
            pendingApprovalRequest: null,
            approvalStatus: null,
            accountPairingCache: null,
            sentNudgeCooldowns: {},
            activeNav: "dashboard",
            activeGroupId: null,
          };
        });
        await clearPersistedQueryCache();
        get().pushToast("Signed out", "info");
      },

      getSignOutOptions: async () => {
        const user = get().currentUser;
        if (!user) return { mode: "unavailable", reason: "error" };
        if (!navigator.onLine) return { mode: "unavailable", reason: "offline" };
        const keyReady = await hasAccountKey();
        if (
          !hasTrustedAccountToken(
            get().tokens,
            user.id,
            keyReady,
            get().accountKeyTrusted
          )
        ) {
          return { mode: "unavailable", reason: "limited" };
        }
        try {
          const [devices, passkeys, codes, myKid] = await Promise.all([
            api.listAccountDevices(user.id, generateNonce()),
            api.listPasskeys(user.id, generateNonce()),
            api.getRecoveryCodesStatus(user.id, generateNonce()),
            getAccountKeyKid(),
          ]);
          const waysBackIn: string[] = [];
          if (devices.some((d) => d.kid !== myKid)) {
            waysBackIn.push("another signed-in device");
          }
          if ((passkeys.count ?? passkeys.passkeys?.length ?? 0) > 0) {
            waysBackIn.push("a passkey");
          }
          if (codes.hasCodes && (codes.remainingCount ?? 0) > 0) {
            waysBackIn.push("a backup code");
          }
          return waysBackIn.length > 0
            ? { mode: "full", waysBackIn }
            : { mode: "no_recovery" };
        } catch {
          return { mode: "unavailable", reason: "error" };
        }
      },

      signOutDevice: async () => {
        const user = get().currentUser;
        if (!user) return;
        if (!navigator.onLine) {
          throw new Error("You're offline — reconnect to sign out of this device.");
        }
        const kid = await getAccountKeyKid();
        if (!kid) {
          throw new Error("Could not find this device's key. Try again.");
        }
        // Kill any live pairing link while this key can still sign requests.
        await get().cancelAccountPairingLink();
        // Remove this browser's push subscription (the server prunes its copy
        // when the key is revoked).
        try {
          const reg = await Promise.race([
            navigator.serviceWorker?.getRegistration?.(),
            new Promise<undefined>((r) => setTimeout(() => r(undefined), 2000)),
          ]);
          const sub = await reg?.pushManager?.getSubscription?.();
          await sub?.unsubscribe();
        } catch {
          // Best effort
        }
        // Revoke this device's key on the server, so the stored key can never
        // be used to sign back in from this browser.
        await api.revokeAccountDevice(kid, user.id, generateNonce());
        clearDraft(STORAGE_KEYS.DRAFT_EXPENSE);
        clearDraft(STORAGE_KEYS.DRAFT_SETTLE);
        clearDraft(STORAGE_KEYS.DRAFT_GROUP);
        try {
          sessionStorage.removeItem(STORAGE_KEYS.GUEST_SECRETS);
        } catch {
          // Ignore storage errors
        }
        await get().switchAccountCleanly();
        get().pushToast("Signed out of this device", "info");
      },

      switchAccountCleanly: async () => {
        clearPairingInFlight();
        set({
          currentUser: null,
          accountKeyTrusted: false,
          accountKeyOwnerEmail: null,
          tokens: {},
          pendingQueue: [],
          pendingNudgeReads: [],
          conflicts: [],
          pendingApprovalRequest: null,
          approvalStatus: null,
          accountPairingCache: null,
          sentNudgeCooldowns: {},
          activeNav: "dashboard",
          activeGroupId: null,
        });
        await clearPersistedQueryCache();
        await clearAllDeviceKeys();
      },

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
        const touchedGroups = new Set<string>();
        let syncedCount = 0;

        try {
          for (const item of queue) {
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
              if (isNetworkError(err)) {
                break;
              }
              // Transient/auth-recoverable failures: keep the item (and every
              // item after it, preserving FIFO order) and retry on the next
              // flush with the SAME nonce, so nothing is lost or duplicated.
              //  - 429: rate limited
              //  - 401: e.g. clock skew outside the signature window
              //  - 409 "already in progress": another tab/request holds the
              //    idempotency lock for this nonce
              if (
                err instanceof ApiError &&
                (err.status === 429 ||
                  err.status === 401 ||
                  (err.status === 409 && isIdempotencyInProgress(err)))
              ) {
                if (err.status === 401) {
                  get().pushToast(
                    "Sync paused: request was rejected. Check your device clock — changes are kept and will retry.",
                    "error"
                  );
                } else if (err.status === 429) {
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
              if (err instanceof ApiError && err.status === 403) {
                get().setGroupTokens(item.groupId, { keyRegistered: false });
                void invalidateUserGroups(get().currentUser?.id);
              }
              set((s) => ({
                pendingQueue: s.pendingQueue.filter((q) => q.id !== item.id),
              }));
              get().pushToast(
                err instanceof Error ? `Sync skipped: ${err.message}` : "Sync error",
                "error"
              );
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

      openInviteGroup: async (groupId, groupSecret, claimToken, linkToken) => {
        if (!navigator.onLine) {
          if (groupSecret && !claimToken && !linkToken) {
            get().setGroupTokens(groupId, { groupSecret });
          }
          set({ activeNav: "group", activeGroupId: groupId });
          return false;
        }
        try {
          const existingTok = get().tokens[groupId];
          const curUserId = get().currentUser?.id;
          const storedGuestSecret =
            existingTok?.groupSecret || readGuestSecret(groupId);
          const activeSecret =
            groupSecret ||
            (isTokenForUser(existingTok, curUserId) ||
            (!existingTok?.keyRegistered && !existingTok?.personId)
              ? storedGuestSecret
              : undefined);
          let claimedPersonId: string | undefined;

          if (linkToken && activeSecret) {
            try {
              const prevUserId = get().currentUser?.id;
              const pubJwk = await prepareGroupKeyForRegistration(groupId);
              const linked = await api.completeDeviceLink(
                groupId,
                linkToken,
                activeSecret,
                pubJwk,
                getDeviceLabel()
              );
              const switchedAccount = !!prevUserId && prevUserId !== linked.person._id;
              if (switchedAccount) {
                await clearPersistedQueryCache();
                clearPairingInFlight();
              }
              set((s) => ({
                currentUser: {
                  id: linked.person._id,
                  name: linked.person.name,
                  email: linked.person.email,
                },
                accountKeyTrusted: linked.trustedForAccount ?? false,
                accountKeyOwnerEmail: linked.person.email.trim().toLowerCase(),
                ...(s.accountPairingCache &&
                s.accountPairingCache.userId !== linked.person._id
                  ? { accountPairingCache: null }
                  : {}),
                ...(switchedAccount
                  ? {
                      tokens: purgeForeignSessionTokens(s.tokens, linked.person._id),
                      pendingQueue: [],
                      pendingNudgeReads: [],
                      conflicts: [],
                      pendingApprovalRequest: null,
                      approvalStatus: null,
                      accountPairingCache: null,
                      sentNudgeCooldowns: {},
                    }
                  : {}),
              }));
              get().setGroupTokens(groupId, {
                keyRegistered: true,
                trustedForAccount: linked.trustedForAccount ?? false,
                personId: linked.personId,
              });
              get().pushToast(
                `Device linked as ${linked.person.name}`,
                "success"
              );
            } catch (err) {
              get().pushToast(
                err instanceof Error
                  ? err.message
                  : "Device link expired or invalid",
                "error"
              );
              return false;
            }
          } else if (claimToken && activeSecret) {
            try {
              const prevUserId = get().currentUser?.id;
              const pubJwk = await prepareGroupKeyForRegistration(groupId);
              const claimed = await api.claimMemberToken(
                groupId,
                claimToken,
                activeSecret,
                pubJwk,
                getDeviceLabel()
              );
              claimedPersonId = claimed.personId;
              const switchedAccount =
                !!prevUserId && prevUserId !== claimed.personId;
              if (switchedAccount) {
                await clearPersistedQueryCache();
                clearPairingInFlight();
              }
              const claimedPerson = claimed.person;
              if (claimedPerson) {
                set((s) => ({
                  currentUser: {
                    id: claimedPerson._id,
                    name: claimedPerson.name,
                    email: claimedPerson.email,
                  },
                  accountKeyTrusted: claimed.trustedForAccount ?? true,
                  accountKeyOwnerEmail: claimedPerson.email.trim().toLowerCase(),
                  ...(s.accountPairingCache &&
                  s.accountPairingCache.userId !== claimedPerson._id
                    ? { accountPairingCache: null }
                    : {}),
                  ...(switchedAccount
                    ? {
                        tokens: purgeForeignSessionTokens(s.tokens, claimedPerson._id),
                        pendingQueue: [],
                        pendingNudgeReads: [],
                        conflicts: [],
                        pendingApprovalRequest: null,
                        approvalStatus: null,
                        accountPairingCache: null,
                      }
                    : {}),
                }));
              } else if (switchedAccount) {
                set((s) => ({
                  tokens: purgeForeignSessionTokens(s.tokens, claimed.personId),
                  pendingQueue: [],
                  pendingNudgeReads: [],
                  conflicts: [],
                  pendingApprovalRequest: null,
                  approvalStatus: null,
                  accountPairingCache: null,
                }));
              }
              get().setGroupTokens(groupId, {
                keyRegistered: true,
                trustedForAccount: claimed.trustedForAccount ?? true,
                personId: claimed.personId,
              });
              get().pushToast("Invite accepted — you're ready to go", "success");
            } catch (err) {
              get().pushToast(
                err instanceof Error
                  ? err.message
                  : "Invite link already used or invalid",
                "error"
              );
              return false;
            }
          } else if (groupSecret) {
            get().setGroupTokens(groupId, { groupSecret });
          }

          const latestTok = get().tokens[groupId];
          const personId = latestTok?.personId || get().currentUser?.id;
          const isRegistered = !!(latestTok?.keyRegistered && personId);

          const detail = await api.getGroup(
            groupId,
            isRegistered
              ? { personId, nonce: generateNonce() }
              : { groupSecret: activeSecret }
          );
          queryClient.setQueryData(queryKeys.groupDetail(groupId), detail);

          if (claimedPersonId && !get().currentUser?.email) {
            const claimedMember = detail.members.find(
              (m) => m._id === claimedPersonId
            );
            if (claimedMember) {
              set({
                currentUser: {
                  id: claimedMember._id,
                  name: claimedMember.name,
                  email: claimedMember.email || "",
                },
              });
            }
          }

          const resolvedUserId = get().currentUser?.id || claimedPersonId;
          if (isRegistered) {
            await Promise.all([
              invalidateUserGroups(resolvedUserId),
              invalidateGroupQueries(groupId),
            ]);
          }

          set({ activeNav: "group", activeGroupId: groupId });
          return true;
        } catch (err) {
          if (!isNetworkError(err)) {
            get().pushToast(
              err instanceof Error ? err.message : "Could not load group",
              "error"
            );
          }
          return false;
        }
      },

      joinGroupViaInvite: async (groupId, name, email) => {
        const secret =
          get().tokens[groupId]?.groupSecret || readGuestSecret(groupId);
        if (!secret) {
          throw new Error("Please open the group using a valid invite link.");
        }
        const trimmedName = name.trim();
        const trimmedEmail = email.trim();
        const cachedDetail = queryClient.getQueryData<RawGroupDetail>(
          queryKeys.groupDetail(groupId)
        );
        if (cachedDetail) {
          const dup = cachedDetail.members.find(
            (m) =>
              m.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
              m.email?.trim().toLowerCase() !== trimmedEmail.toLowerCase()
          );
          if (dup) {
            throw new Error(
              `A member named "${trimmedName}" is already in this group. Please use a distinct name.`
            );
          }
        }

        const pubJwk = await prepareGroupKeyForRegistration(groupId);
        const joined = await api.joinGroup(
          groupId,
          {
            name: trimmedName,
            email: trimmedEmail,
            publicKeyJwk: pubJwk,
            deviceLabel: getDeviceLabel(),
          },
          secret
        );

        const personId = joined.personId || joined.person?._id;
        if (!personId) {
          throw new Error("Could not join group.");
        }

        const userObj: Person = joined.person
          ? {
              id: joined.person._id,
              name: joined.person.name,
              email: joined.person.email,
            }
          : { id: personId, name: trimmedName, email: trimmedEmail };

        const prevUserId = get().currentUser?.id;
        const switchedAccount = !!prevUserId && prevUserId !== personId;
        if (switchedAccount) {
          await clearPersistedQueryCache();
        }
        set((s) => ({
          currentUser: userObj,
          accountKeyTrusted: joined.trustedForAccount ?? true,
          accountKeyOwnerEmail: userObj.email.trim().toLowerCase(),
          ...(switchedAccount
            ? {
                tokens: purgeForeignSessionTokens(s.tokens, personId),
                pendingQueue: [],
                pendingNudgeReads: [],
                conflicts: [],
                pendingApprovalRequest: null,
                approvalStatus: null,
                sentNudgeCooldowns: {},
              }
            : {}),
        }));
        get().setGroupTokens(groupId, {
          keyRegistered: true,
          trustedForAccount: joined.trustedForAccount ?? true,
          personId,
        });

        await Promise.all([
          invalidateUserGroups(personId),
          invalidateGroupQueries(groupId),
        ]);
        set({ activeNav: "group", activeGroupId: groupId });
        get().pushToast(`Joined group as ${userObj.name}`, "success");
      },

      addExpense: async ({
        groupId,
        title,
        amount,
        paidBy,
        category,
        expenseDate,
        notes,
        kind,
        source,
        splits,
      }) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Join the group via its invite link before adding expenses.",
            "error"
          );
          throw new Error("Please join the group first.");
        }

        const nonce = generateNonce();
        const trimmedNotes = notes?.trim();
        const apiPayload = {
          description: title,
          amount,
          paid_by: paidBy,
          ...(category ? { category } : {}),
          ...(expenseDate ? { expenseDate } : {}),
          ...(trimmedNotes ? { notes: trimmedNotes } : {}),
          ...(kind ? { kind } : {}),
          ...(source ? { source } : {}),
          split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        };

        const queueOffline = () => {
          const tempId = uid("offline_exp");
          set((s) => ({
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                nonce,
                type: "ADD_EXPENSE",
                tempId,
                groupId,
                payload: apiPayload,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Saved offline — will sync when online", "info");
        };

        if (!navigator.onLine) {
          queueOffline();
          return;
        }

        try {
          await api.addExpense(groupId, apiPayload, personId, nonce);
          await invalidateGroupQueries(groupId);
          get().pushToast("Expense added", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          throw err;
        }
      },

      updateExpense: async (
        groupId,
        expenseId,
        { title, amount, paidBy, category, expenseDate, notes, kind, source, splits }
      ) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Only the expense creator can edit this expense.",
            "error"
          );
          throw new Error("Only the expense creator can edit this expense.");
        }

        const cachedExps = unwrapPaginated(
          queryClient.getQueryData<RawExpense[] | PaginatedResponse<RawExpense>>(
            queryKeys.groupExpenses(groupId)
          )
        ).items;
        const existingExp = cachedExps.find((e) => e._id === expenseId);
        const nonce = generateNonce();
        const trimmedNotes = notes !== undefined ? notes.trim() : undefined;
        const apiPayload = {
          description: title,
          amount,
          paid_by: paidBy,
          ...(category ? { category } : {}),
          ...(expenseDate ? { expenseDate } : {}),
          ...(trimmedNotes !== undefined ? { notes: trimmedNotes } : {}),
          ...(kind ? { kind } : {}),
          ...(source ? { source } : {}),
          expectedVersion: existingExp?.version ?? 1,
          split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
        };

        const queueOffline = () => {
          set((s) => ({
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                nonce,
                type: "UPDATE_EXPENSE",
                groupId,
                expenseId,
                payload: apiPayload,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast("Edit saved offline — will sync when online", "info");
        };

        if (!navigator.onLine || expenseId.startsWith("offline_")) {
          queueOffline();
          return;
        }

        try {
          await api.updateExpense(
            groupId,
            expenseId,
            apiPayload,
            personId,
            nonce
          );
          await invalidateGroupQueries(groupId);
          get().pushToast("Expense updated", "success");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          throw err;
        }
      },

      deleteExpense: async (groupId, expenseId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Only the person who paid can delete this expense.",
            "error"
          );
          return;
        }

        const cachedExp = unwrapPaginated(
          queryClient.getQueryData<RawExpense[] | PaginatedResponse<RawExpense>>(
            queryKeys.groupExpenses(groupId)
          )
        ).items.find((e) => e._id === expenseId);
        const expectedVersion = cachedExp?.version;

        const nonce = generateNonce();
        const queueOffline = () => {
          set((s) => {
            if (expenseId.startsWith("offline_")) {
              return {
                pendingQueue: s.pendingQueue.filter(
                  (q) =>
                    !(
                      (q.type === "ADD_EXPENSE" && q.tempId === expenseId) ||
                      (q.type === "UPDATE_EXPENSE" && q.expenseId === expenseId)
                    )
                ),
              };
            }
            return {
              pendingQueue: [
                ...s.pendingQueue,
                {
                  id: uid("q"),
                  nonce,
                  type: "DELETE_EXPENSE",
                  groupId,
                  expenseId,
                  expectedVersion,
                  createdAt: new Date().toISOString(),
                },
              ],
            };
          });
          get().pushToast(
            expenseId.startsWith("offline_")
              ? "Unsynced expense removed"
              : "Delete saved offline — it will sync when you're back online",
            "info"
          );
        };

        if (!navigator.onLine || expenseId.startsWith("offline_")) {
          queueOffline();
          return;
        }

        try {
          await api.deleteExpense(
            groupId,
            expenseId,
            personId,
            nonce,
            expectedVersion
          );
          await invalidateGroupQueries(groupId);
          get().pushToast("Expense deleted", "info");
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          get().pushToast(
            err instanceof Error ? err.message : "Failed to delete expense",
            "error"
          );
        }
      },

      disputeExpense: async (groupId, expenseId, reason) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to flag an expense.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        const trimmed = reason.trim();
        if (!trimmed) {
          throw new Error("Please enter a reason for flagging this expense.");
        }
        await api.disputeExpense(
          groupId,
          expenseId,
          trimmed,
          personId,
          generateNonce()
        );
        await invalidateGroupQueries(groupId);
        get().pushToast("Expense flagged for review", "info");
      },

      clearExpenseDispute: async (groupId, expenseId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to clear a dispute.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        await api.clearExpenseDispute(
          groupId,
          expenseId,
          personId,
          generateNonce()
        );
        await invalidateGroupQueries(groupId);
        get().pushToast("Dispute cleared", "success");
      },

      confirmExpense: async (groupId, expenseId, expectedVersion) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to confirm this expense.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        try {
          await api.confirmExpense(
            groupId,
            expenseId,
            personId,
            generateNonce(),
            expectedVersion
          );
        } finally {
          // A 409 (already confirmed / changed) still means our copy is stale.
          await invalidateGroupQueries(groupId);
        }
        get().pushToast("Expense confirmed", "success");
      },

      rejectExpense: async (groupId, expenseId, reason, expectedVersion) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to reject this expense.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        try {
          await api.rejectExpense(
            groupId,
            expenseId,
            personId,
            generateNonce(),
            reason,
            expectedVersion
          );
        } finally {
          await invalidateGroupQueries(groupId);
        }
        get().pushToast("Expense rejected", "info");
      },

      recordSettlement: async ({
        groupId,
        from,
        to,
        amount,
        note,
        counterpartyName,
      }) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Please join the group first before settling up.",
            "error"
          );
          throw new Error("Please join the group first.");
        }

        // Receiver recording a payment they got: send `from` so the server confirms it at once.
        // Otherwise keep the legacy {to, amount} shape (payer = caller → pending).
        const receiverRecorded = to === personId && from !== personId;
        const payload = receiverRecorded
          ? { to, amount, note, from }
          : { to, amount, note };
        const nonce = generateNonce();
        const queueOffline = () => {
          const tempId = uid("offline_stl");
          set((s) => ({
            pendingQueue: [
              ...s.pendingQueue,
              {
                id: uid("q"),
                nonce,
                type: "RECORD_SETTLEMENT",
                tempId,
                groupId,
                from,
                payload,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
          get().pushToast(
            receiverRecorded
              ? "Payment saved offline — will sync when online"
              : "Payment saved offline — it will be sent for confirmation when you're back online",
            "info"
          );
          if (!receiverRecorded) {
            clearRemindersSettledBy(get().currentUser?.id, groupId, to, (id) =>
              get().markNudgeRead(id)
            );
          }
        };

        if (!navigator.onLine) {
          queueOffline();
          return "queued";
        }

        try {
          const created = await api.recordSettlement(
            groupId,
            payload,
            personId,
            nonce
          );
          await invalidateGroupQueries(groupId);
          const status =
            created?.status === "confirmed" || receiverRecorded
              ? "confirmed"
              : "pending";
          const who = counterpartyName?.trim() || (receiverRecorded ? "" : "them");
          get().pushToast(
            status === "confirmed"
              ? who
                ? `Payment from ${who} recorded`
                : "Payment recorded"
              : `Payment recorded — waiting for ${who} to confirm`,
            "success"
          );
          if (!receiverRecorded) {
            clearRemindersSettledBy(get().currentUser?.id, groupId, to, (id) =>
              get().markNudgeRead(id)
            );
          }
          return status;
        } catch (err) {
          if (isNetworkError(err)) {
            queueOffline();
            return "queued";
          }
          if (err instanceof ApiError && err.status === 403) {
            get().setGroupTokens(groupId, { keyRegistered: false });
            void invalidateUserGroups(get().currentUser?.id);
          }
          throw err;
        }
      },

      voidSettlement: async (groupId, settlementId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to void a settlement.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        await api.voidSettlement(
          groupId,
          settlementId,
          personId,
          generateNonce()
        );
        await invalidateGroupQueries(groupId);
        get().pushToast("Settlement voided", "info");
      },

      confirmSettlement: (groupId, settlementId) =>
        respondToSettlement(groupId, settlementId, "confirm"),

      rejectSettlement: (groupId, settlementId, reason) =>
        respondToSettlement(groupId, settlementId, "reject", reason),

      cancelSettlement: (groupId, settlementId) =>
        respondToSettlement(groupId, settlementId, "cancel"),

      createGroup: async ({ name, category, members }) => {
        const user = get().currentUser;
        if (!user) {
          throw new Error("Please sign in first before creating a group.");
        }
        let accountKeyReady = await hasAccountKey();
        if (!accountKeyReady) {
          for (const [gid, tok] of Object.entries(get().tokens)) {
            if (isTokenForUser(tok, user.id, true)) {
              if (await syncGroupKeyToAccount(gid)) {
                accountKeyReady = true;
                break;
              }
            }
          }
        }
        const isTrusted = hasTrustedAccountToken(
          get().tokens,
          user.id,
          accountKeyReady,
          get().accountKeyTrusted
        );
        if (!isTrusted) {
          throw new Error("Please verify this device before creating a group.");
        }

        const res = await api.createGroup(
          { name, category, members },
          user.id,
          generateNonce()
        );
        const groupId = res.group._id;

        const myClaim = res.claimTokens?.[user.id];
        if (myClaim) {
          const pubJwk = await prepareGroupKeyForRegistration(groupId);
          const claimed = await api.claimMemberToken(
            groupId,
            myClaim,
            res.groupSecret,
            pubJwk,
            getDeviceLabel()
          );
          get().setGroupTokens(groupId, {
            keyRegistered: true,
            trustedForAccount: true,
            personId: claimed.personId,
          });
        } else {
          await prepareGroupKeyForRegistration(groupId);
          get().setGroupTokens(groupId, {
            keyRegistered: true,
            trustedForAccount: true,
            personId: user.id,
          });
        }

        set({
          accountKeyTrusted: true,
          accountKeyOwnerEmail:
            get().currentUser?.email?.trim().toLowerCase() ?? null,
        });

        await Promise.all([
          invalidateUserGroups(user.id),
          invalidateGroupQueries(groupId),
        ]);
        set({ activeNav: "group", activeGroupId: groupId });
        get().pushToast(`Group "${name}" created`, "success");
        return groupId;
      },

      ensureDirectGroup: async (friendId, friendHint) => {
        const me = get().currentUser;
        if (!me) throw new Error("Please sign in first.");
        if (!friendId) throw new Error("Friend not found.");
        if (friendId === me.id) {
          throw new Error("You cannot split with yourself.");
        }

        const flightKey = `${me.id}:${friendId}`;
        const existingFlight = directGroupInFlight.get(flightKey);
        if (existingFlight) {
          return existingFlight;
        }

        const tokens = get().tokens;
        const candidateMap = new Map<string, RawUserGroup | RawGroupDetail>();
        for (const g of getCachedUserGroups(me.id)) {
          if (g?._id) candidateMap.set(g._id, g);
        }
        for (const [gid, tok] of Object.entries(tokens)) {
          if (!isTokenForUser(tok, me.id, true) || candidateMap.has(gid)) {
            continue;
          }
          const detail = queryClient.getQueryData<RawGroupDetail>(
            queryKeys.groupDetail(gid)
          );
          if (detail?._id) candidateMap.set(detail._id, detail);
        }

        const isTwoMemberDirectMatch = (
          g: RawUserGroup | RawGroupDetail
        ): boolean => {
          // A ledger converted into a group (someone was added) is never a 1:1 again.
          if (g.isDirect === false) return false;
          if (!Array.isArray(g.members) || g.members.length !== 2) return false;
          if (!isTokenForUser(get().tokens[g._id], me.id, true)) return false;
          const ids = new Set(g.members.map((m) => m._id));
          return ids.has(me.id) && ids.has(friendId);
        };

        const candidates = Array.from(candidateMap.values());
        const existing =
          candidates.find(
            (g) => isTwoMemberDirectMatch(g) && g.isDirect === true
          ) ??
          candidates.find(
            (g) => isTwoMemberDirectMatch(g) && g.category === "default"
          ) ?? candidates.find((g) => isTwoMemberDirectMatch(g));

        if (existing) {
          set({ activeNav: "group", activeGroupId: existing._id });
          return existing._id;
        }

        if (!navigator.onLine) {
          throw new Error(
            "You are offline — reconnect to open this 1-on-1 ledger."
          );
        }

        let friendEmail = friendHint?.email?.trim() || undefined;
        if (!friendEmail) {
          for (const g of candidateMap.values()) {
            const match = g.members?.find(
              (m) => m._id === friendId && m.email?.trim()
            );
            if (match?.email?.trim()) {
              friendEmail = match.email.trim();
              break;
            }
          }
        }
        if (!friendEmail) {
          const detailQueries = queryClient.getQueriesData<RawGroupDetail>({
            queryKey: ["group"],
          });
          for (const [key, detail] of detailQueries) {
            if (
              key[2] !== "detail" ||
              !detail ||
              !Array.isArray(detail.members)
            ) {
              continue;
            }
            const match = detail.members.find(
              (m) => m._id === friendId && m.email?.trim()
            );
            if (match?.email?.trim()) {
              friendEmail = match.email.trim();
              break;
            }
          }
        }

        const task = (async () => {
          const res = await api.ensureDirectGroup(
            friendId,
            me.id,
            generateNonce(),
            friendEmail
          );
          const groupId = res.group._id;
          await bindAccountKeyToGroup(groupId);
          get().setGroupTokens(groupId, {
            keyRegistered: true,
            trustedForAccount: true,
            personId: me.id,
          });

          queryClient.setQueryData<RawUserGroup[]>(
            queryKeys.userGroups(me.id),
            (prev) => {
              const list = Array.isArray(prev) ? prev : [];
              const hasGroup = list.some((g) => g._id === groupId);
              return hasGroup
                ? list.map((g) => (g._id === groupId ? res.group : g))
                : [res.group, ...list];
            }
          );
          queryClient.setQueryData<RawGroupDetail>(
            queryKeys.groupDetail(groupId),
            res.group
          );

          set({ activeNav: "group", activeGroupId: groupId });

          if (res.created && res.claimToken && res.groupSecret) {
            const personalUrl = `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}&claim=${res.claimToken}`;
            const copied = await copyToClipboard(personalUrl);
            const expiry = formatLinkExpiry(res.claimTokenExpiresAt);
            get().pushToast(
              copied
                ? `Personal invite link copied${expiry ? ` — ${expiry}` : ""}`
                : `Opened ${res.group.name}`,
              copied ? "success" : "info"
            );
          } else {
            get().pushToast(`Opened ${res.group.name}`, "info");
          }

          return groupId;
        })();

        directGroupInFlight.set(flightKey, task);
        try {
          return await task;
        } finally {
          if (directGroupInFlight.get(flightKey) === task) {
            directGroupInFlight.delete(flightKey);
          }
        }
      },

      addFriend: async (name, email) => {
        const me = get().currentUser;
        if (!me) {
          throw new Error("Please sign in first.");
        }
        if (!me.id || !get().accountKeyTrusted) {
          throw new Error("Verify this device before adding friends.");
        }
        const p = await api.resolveContact(
          name.trim(),
          email.trim(),
          me.id,
          generateNonce()
        );
        if (p._id === me.id) {
          throw new Error("You cannot add yourself as a friend.");
        }
        await get().ensureDirectGroup(p._id, {
          id: p._id,
          name: p.name,
          email: p.email,
        });
      },

      addMemberToGroup: async (groupId, name, email) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          get().pushToast(
            "Please open or join this group first to add members.",
            "error"
          );
          throw new Error("Please join this group first.");
        }
        const meId = get().currentUser?.id;
        const cachedGroup =
          (meId
            ? getCachedUserGroups(meId).find((g) => g?._id === groupId)
            : undefined) ??
          queryClient.getQueryData<RawGroupDetail>(
            queryKeys.groupDetail(groupId)
          );
        const wasDirect = Boolean(
          cachedGroup &&
            (cachedGroup.isDirect ??
              (cachedGroup.category === "default" &&
                cachedGroup.members?.length === 2))
        );
        const res = await api.addMemberToGroup(
          groupId,
          { name: name.trim(), email: email.trim() },
          personId,
          generateNonce()
        );
        if (wasDirect) {
          // The server converted the 1:1 ledger into a normal group: move it out of the
          // 1:1 lists immediately (the refetch below brings the authoritative shape).
          const patch = (g: RawUserGroup | RawGroupDetail) => ({
            ...g,
            isDirect: false,
            ...(res.group?.name ? { name: res.group.name } : {}),
            ...(res.group?.owner ? { owner: res.group.owner } : {}),
          });
          if (meId) {
            queryClient.setQueryData<RawUserGroup[]>(
              queryKeys.userGroups(meId),
              (prev) =>
                Array.isArray(prev)
                  ? prev.map((g) => (g._id === groupId ? patch(g) : g))
                  : prev
            );
          }
          queryClient.setQueryData<RawGroupDetail>(
            queryKeys.groupDetail(groupId),
            (prev) => (prev ? patch(prev) : prev)
          );
          set({ activeNav: "group", activeGroupId: groupId });
        }
        await Promise.all([
          invalidateGroupQueries(groupId),
          invalidateUserGroups(meId),
        ]);
        if (res.claimToken) {
          let secret: string | undefined;
          try {
            const inv = await api.getInviteSecret(
              groupId,
              personId,
              generateNonce()
            );
            secret = inv.groupSecret;
          } catch {
            // Ignore if invite secret unavailable
          }
          if (secret) {
            const personalUrl = `${window.location.origin}/?group=${groupId}&secret=${secret}&claim=${res.claimToken}`;
            const copied = await copyToClipboard(personalUrl);
            const expiry = formatLinkExpiry(res.claimTokenExpiresAt);
            get().pushToast(
              copied
                ? `${name} added — personal invite link copied${expiry ? ` (${expiry.toLowerCase()})` : ""}`
                : `${name} added to group`,
              "success"
            );
            return;
          }
        }
        get().pushToast(
          wasDirect
            ? `${name} added — your 1:1 is now a group`
            : `${name} added to group`,
          "success"
        );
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

      fetchInviteLink: async (groupId) => {
        const t = get().tokens[groupId];
        const curUserId = get().currentUser?.id;
        const personId = t?.personId || curUserId;
        if (isTokenForUser(t, curUserId, true) && personId) {
          if (!navigator.onLine) {
            throw new Error("Reconnect to copy the invite link");
          }
          const res = await queryClient.fetchQuery({
            queryKey: queryKeys.groupInvite(groupId),
            queryFn: () => api.getInviteSecret(groupId, personId, generateNonce()),
          });
          return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
        }
        const cached =
          (!t?.keyRegistered ? t?.groupSecret : undefined) ||
          readGuestSecret(groupId);
        if (cached) {
          return `${window.location.origin}/?group=${groupId}&secret=${cached}`;
        }
        return `${window.location.origin}/?group=${groupId}`;
      },

      getInviteExpiry: (groupId) =>
        queryClient.getQueryData<{ expiresAt?: string | null }>(
          queryKeys.groupInvite(groupId)
        )?.expiresAt ?? null,

      sendMemberInvite: async (groupId, targetPersonId, targetName) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Only verified group members can send invite links.");
        }
        if (!navigator.onLine) {
          throw new Error("Reconnect to send a new invite link");
        }
        const res = await api.inviteMember(
          groupId,
          targetPersonId,
          personId,
          generateNonce()
        );
        if (!res.claimToken) {
          get().pushToast(
            res.message ||
              `${targetName} can unlock this group from their own device.`,
            "info"
          );
          return { copied: false, expiresAt: null, issued: false };
        }
        const inv = await queryClient.fetchQuery({
          queryKey: queryKeys.groupInvite(groupId),
          queryFn: () =>
            api.getInviteSecret(groupId, personId, generateNonce()),
          staleTime: 0,
        });
        const url = `${window.location.origin}/?group=${groupId}&secret=${inv.groupSecret}&claim=${res.claimToken}`;
        const copied = await copyToClipboard(url);
        const expiry = formatLinkExpiry(res.expiresAt);
        get().pushToast(
          copied
            ? `New invite link for ${targetName} copied${expiry ? ` — ${expiry.toLowerCase()}` : ""}`
            : "Could not copy the invite link automatically",
          copied ? "success" : "error"
        );
        return { copied, expiresAt: res.expiresAt, issued: true };
      },

      rotateInviteLink: async (groupId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error(
            "Only verified group members can reset the invite link."
          );
        }
        const res = await api.rotateInviteSecret(
          groupId,
          personId,
          generateNonce()
        );
        queryClient.setQueryData(queryKeys.groupInvite(groupId), res);
        get().pushToast("Invite link reset — old links invalidated", "success");
        return `${window.location.origin}/?group=${groupId}&secret=${res.groupSecret}`;
      },

      generateDeviceLinkUrl: async (groupId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error(
            "Only verified group members can link another device."
          );
        }
        const res = await api.createDeviceLink(
          groupId,
          personId,
          generateNonce()
        );
        const inv = await api.getInviteSecret(
          groupId,
          personId,
          generateNonce()
        );
        return `${window.location.origin}/?group=${groupId}&secret=${inv.groupSecret}&link=${res.linkToken}`;
      },

      fetchMyDevices: async (groupId) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) return [];
        return queryClient.fetchQuery({
          queryKey: queryKeys.groupDevices(groupId),
          queryFn: () => api.getMyDevices(groupId, personId, generateNonce()),
        });
      },

      revokeDevice: async (groupId, kid) => {
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        await api.revokeDevice(groupId, kid, personId, generateNonce());
        await queryClient.invalidateQueries({
          queryKey: queryKeys.groupDevices(groupId),
          exact: true,
        });
        get().pushToast("Device revoked", "info");
      },

      generateMemberRecoveryUrl: async (groupId, targetPersonId) => {
        const t = get().tokens[groupId];
        const ownerId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !ownerId) {
          throw new Error("Only the group owner can generate a recovery link.");
        }
        const res = await api.recoverMemberDevice(
          groupId,
          targetPersonId,
          ownerId,
          generateNonce()
        );
        const inv = await api.getInviteSecret(
          groupId,
          ownerId,
          generateNonce()
        );
        return `${window.location.origin}/?group=${groupId}&secret=${inv.groupSecret}&link=${res.linkToken}`;
      },

      kickMember: async (groupId, targetPersonId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to remove a member.");
        }
        const t = get().tokens[groupId];
        const ownerId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !ownerId) {
          throw new Error("Only the group owner can remove members.");
        }
        await api.kickGroupMember(
          groupId,
          targetPersonId,
          ownerId,
          generateNonce()
        );
        get().pushToast("Member removed from group", "info");
        await Promise.all([
          invalidateGroupQueries(groupId),
          invalidateUserGroups(get().currentUser?.id),
        ]);
      },

      transferOwnership: async (groupId, newOwnerId) => {
        if (!navigator.onLine) {
          throw new Error(
            "You are offline — reconnect to transfer ownership."
          );
        }
        const t = get().tokens[groupId];
        const ownerId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !ownerId) {
          throw new Error("Only the group owner can transfer ownership.");
        }
        await api.transferGroupOwnership(
          groupId,
          newOwnerId,
          ownerId,
          generateNonce()
        );
        get().pushToast("Group ownership transferred", "success");
        await Promise.all([
          invalidateGroupQueries(groupId),
          invalidateUserGroups(get().currentUser?.id),
        ]);
      },

      updateGroup: async (groupId, payload) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to update group settings.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Only the group owner can update group settings.");
        }
        await api.updateGroup(groupId, payload, personId, generateNonce());
        get().pushToast("Group updated", "success");
        await Promise.all([
          invalidateGroupQueries(groupId),
          invalidateUserGroups(get().currentUser?.id),
        ]);
      },

      archiveGroup: async (groupId, archived) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to update archive status.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Only the group owner can archive this group.");
        }
        await api.archiveGroup(groupId, archived, personId, generateNonce());
        get().pushToast(
          archived ? "Group archived (read-only)" : "Group restored",
          "info"
        );
        await Promise.all([
          invalidateGroupQueries(groupId),
          invalidateUserGroups(get().currentUser?.id),
        ]);
      },

      leaveGroup: async (groupId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to leave this group.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join this group first.");
        }
        await api.leaveGroup(groupId, personId, generateNonce());
        const userId = get().currentUser?.id;
        set((s) => {
          const nextTokens = { ...s.tokens };
          delete nextTokens[groupId];
          const leavingActive =
            s.activeNav === "group" && s.activeGroupId === groupId;
          return {
            pendingQueue: s.pendingQueue.filter((q) => q.groupId !== groupId),
            tokens: nextTokens,
            ...(leavingActive
              ? { activeNav: "dashboard" as const, activeGroupId: null }
              : {}),
          };
        });
        queryClient.removeQueries({ queryKey: ["group", groupId] });
        await invalidateUserGroups(userId);
        get().pushToast("Left group", "info");
      },

      updateMyUpiId: async (upiId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to save your UPI ID.");
        }
        const user = get().currentUser;
        if (!user) {
          throw new Error("Please sign in first.");
        }
        const normalized = upiId?.trim() || "";
        const updated = await api.updateMyUpiId(
          normalized,
          user.id,
          generateNonce()
        );
        set((s) => ({
          currentUser: s.currentUser
            ? { ...s.currentUser, upiId: updated.upiId }
            : null,
        }));
        await Promise.all([
          invalidateUserGroups(user.id),
          queryClient.invalidateQueries({ queryKey: ["group"] }),
        ]);
        get().pushToast(
          updated.upiId ? "UPI ID saved" : "UPI ID removed",
          "success"
        );
      },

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

      createGroupTemplate: async (
        groupId,
        {
          title,
          amount,
          category,
          notes,
          splitMethod = "exact",
          splits,
          cadence = "monthly",
          dayOfMonth = 1,
          nextDueDate,
        }
      ) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to save a recurring template.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        const clampedDay = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
        await api.createGroupTemplate(
          groupId,
          {
            title: title.trim(),
            amount,
            ...(category ? { category } : {}),
            ...(notes?.trim() ? { notes: notes.trim() } : {}),
            splitMethod,
            split_details: splits.map((s) => ({ id: s.personId, share: s.share })),
            cadence,
            dayOfMonth: clampedDay,
            ...(nextDueDate ? { nextDueDate } : {}),
          },
          personId,
          generateNonce()
        );
        await queryClient.invalidateQueries({
          queryKey: queryKeys.groupTemplates(groupId),
          exact: true,
        });
      },

      updateGroupTemplate: async (groupId, templateId, action) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to update templates.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        await api.updateGroupTemplate(
          groupId,
          templateId,
          action,
          personId,
          generateNonce()
        );
        await queryClient.invalidateQueries({
          queryKey: queryKeys.groupTemplates(groupId),
          exact: true,
        });
        if (action === "advance") {
          get().pushToast("Skipped to next occurrence", "info");
        } else if (action === "pause") {
          get().pushToast("Recurring template paused", "info");
        } else {
          get().pushToast("Recurring template resumed", "success");
        }
      },

      deleteGroupTemplate: async (groupId, templateId) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to delete templates.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        await api.deleteGroupTemplate(
          groupId,
          templateId,
          personId,
          generateNonce()
        );
        await queryClient.invalidateQueries({
          queryKey: queryKeys.groupTemplates(groupId),
          exact: true,
        });
        get().pushToast("Recurring template removed", "info");
      },

      postRecurringTemplate: async (groupId, template) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to post recurring expense.");
        }
        const t = get().tokens[groupId];
        const personId = t?.personId || get().currentUser?.id;
        if (!t?.keyRegistered || !personId) {
          throw new Error("Please join the group first.");
        }
        const d = new Date();
        const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const resolvedSplits = resolveTemplateInrSplits(template);
        await get().addExpense({
          groupId,
          title: template.title,
          amount: template.amount,
          paidBy: template.paidBy || personId,
          category: template.category,
          expenseDate: todayYmd,
          notes: template.notes,
          splits: resolvedSplits,
        });
        await api.updateGroupTemplate(
          groupId,
          template.id,
          "advance",
          personId,
          generateNonce()
        );
        await queryClient.invalidateQueries({
          queryKey: queryKeys.groupTemplates(groupId),
          exact: true,
        });
      },

      exportMyData: async () => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to download your data.");
        }
        const user = get().currentUser;
        if (!user) {
          throw new Error("Please sign in first.");
        }
        const data = await api.exportMyData(user.id, generateNonce());
        const d = new Date();
        const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const blob = new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        try {
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = `splitr-export-${ymd}.json`;
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
        } finally {
          URL.revokeObjectURL(url);
        }
        get().pushToast("Data export downloaded", "success");
      },

      deleteMyAccount: async ({ confirmEmail, confirmUnsettled }) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to delete your account.");
        }
        const user = get().currentUser;
        if (!user) {
          throw new Error("Please sign in first.");
        }
        await api.deleteMyAccount(
          { confirmEmail, confirmUnsettled },
          user.id,
          generateNonce()
        );
        await get().switchAccountCleanly();
        get().pushToast("Account permanently deleted", "info");
      },

      fetchAccountDevices: async () => {
        const user = get().currentUser;
        if (!user) return [];
        return queryClient.fetchQuery({
          queryKey: queryKeys.accountDevices(user.id),
          queryFn: () => api.listAccountDevices(user.id, generateNonce()),
        });
      },

      revokeAccountDevice: async (kid) => {
        if (!navigator.onLine) {
          throw new Error("You are offline — reconnect to revoke a device.");
        }
        const user = get().currentUser;
        if (!user) {
          throw new Error("Please verify this device first.");
        }
        await api.revokeAccountDevice(kid, user.id, generateNonce());
        await queryClient.invalidateQueries({
          queryKey: queryKeys.accountDevices(user.id),
          exact: true,
        });
        get().pushToast("Device revoked", "info");
      },

      dismissOutgoingApproval: () =>
        set({ pendingApprovalRequest: null, approvalStatus: null }),

      resendOutgoingApproval: async () => {
        const user = get().currentUser;
        if (!user) return;
        if (!navigator.onLine) {
          get().pushToast(
            "You are offline — reconnect to resend approval request.",
            "error"
          );
          return;
        }
        try {
          const pubJwk = await exportAccountPublicKeyJwk();
          const res = await api.requestDeviceApproval(
            user.email,
            pubJwk,
            getDeviceLabel()
          );
          if (res.requiresApproval && res.requestId && res.code) {
            set({
              pendingApprovalRequest: {
                requestId: res.requestId,
                code: res.code,
                pollToken: res.pollToken,
              },
              approvalStatus: "waiting",
            });
            get().pushToast(
              `Enter code ${res.code} on your other device to approve`,
              "success"
            );
          } else if (res.hasRegisteredDevices === false) {
            set({ pendingApprovalRequest: null, approvalStatus: "no_device" });
            get().pushToast(
              "No verified device found yet — open your group invite link to verify.",
              "info"
            );
          } else {
            get().pushToast(
              "No other registered device found for this account",
              "info"
            );
          }
        } catch (err) {
          get().pushToast(
            err instanceof Error
              ? err.message
              : "Could not resend approval request",
            "error"
          );
        }
      },

      unlockWithLinkUrl: async (rawUrl) => {
        const trimmed = rawUrl.trim();
        if (!trimmed) {
          throw new Error("Please paste an invite or recovery link.");
        }
        let params: URLSearchParams;
        try {
          const parsed = new URL(
            trimmed.startsWith("http")
              ? trimmed
              : `${window.location.origin}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`
          );
          params = parsed.searchParams;
        } catch {
          throw new Error("That does not look like a valid Splitr link.");
        }

        const accountLink = params.get("accountLink") || undefined;
        const groupId = params.get("group") || undefined;
        const secret = params.get("secret") || undefined;
        const claim = params.get("claim") || undefined;
        const link = params.get("link") || undefined;

        if (accountLink || (groupId && (claim || link))) {
          const st = get();
          if (st.currentUser && st.accountKeyTrusted) {
            await st.switchAccountCleanly();
          } else if (
            !st.currentUser &&
            !st.accountKeyOwnerEmail &&
            Object.keys(st.tokens).length === 0 &&
            (await hasAccountKey())
          ) {
            await clearAllDeviceKeys();
          }
        }

        if (accountLink) {
          await get().completeAccountLink(accountLink);
          return;
        }
        if (groupId && (secret || claim || link)) {
          const ok = await get().openInviteGroup(groupId, secret, claim, link);
          if (!ok) {
            throw new Error("Could not open invite or recovery link.");
          }
          return;
        }
        throw new Error("Link is missing invite or recovery parameters.");
      },

      applyApprovedGroups: async (groups, approvedPersonId) => {
        const prevUser = get().currentUser;
        if (!prevUser || !get().pendingApprovalRequest) return;
        // Sign-in of an existing account starts without a personId (POST /users
        // no longer reveals it); the approval response is where we learn it.
        const personId = approvedPersonId || prevUser.id;
        if (!personId) {
          // Approved but id unknown (legacy server/WS replay): fetch via poll.
          set({ approvalStatus: "waiting" });
          return;
        }
        const user =
          prevUser.id === personId ? prevUser : { ...prevUser, id: personId };
        set((s) => ({
          ...(prevUser.id !== personId
            ? {
                currentUser: user,
                tokens: purgeForeignSessionTokens(s.tokens, personId),
              }
            : {}),
          accountKeyTrusted: true,
          accountKeyOwnerEmail: user.email.trim().toLowerCase(),
          pendingApprovalRequest: null,
          approvalStatus: null,
        }));
        for (const g of groups) {
          await bindAccountKeyToGroup(g.groupId);
          get().setGroupTokens(g.groupId, {
            keyRegistered: true,
            trustedForAccount: true,
            personId: user.id,
          });
        }
        await invalidateUserGroups(user.id);
        await Promise.all(
          groups.map((g) => invalidateGroupQueries(g.groupId))
        );
        get().pushToast("Device approved — full access unlocked", "success");
      },

      handleApprovalOutcome: (status) => {
        if (!get().pendingApprovalRequest) return;
        set({ pendingApprovalRequest: null, approvalStatus: status });
        if (status === "denied") {
          get().pushToast(
            "Sign-in request was denied on your other device",
            "error"
          );
        } else if (status === "expired") {
          get().pushToast(
            "Approval code expired — tap Resend to try again",
            "info"
          );
        }
      },

      setIncomingApprovals: (list, replay = true) => {
        const userId = get().currentUser?.id;
        if (!userId) return;
        if (replay) {
          queryClient.setQueryData(queryKeys.accountApprovals(userId), list);
          return;
        }
        queryClient.setQueryData<IncomingApproval[]>(
          queryKeys.accountApprovals(userId),
          (prev) => {
            const existing = Array.isArray(prev) ? prev : [];
            const seen = new Set(list.map((r) => r._id));
            return [...list, ...existing.filter((r) => !seen.has(r._id))];
          }
        );
      },

      pollOutgoingApproval: async () => {
        const req = get().pendingApprovalRequest;
        const user = get().currentUser;
        if (!req || !user || !navigator.onLine) return;
        try {
          const res = await api.getDeviceApprovalStatus(
            req.requestId,
            req.pollToken
          );
          if (res.status === "approved" && res.groups) {
            await get().applyApprovedGroups(res.groups, res.personId);
          } else if (res.status === "denied" || res.status === "expired") {
            get().handleApprovalOutcome(res.status);
          }
        } catch {
          // Ignore transient poll errors
        }
      },

      checkIncomingApprovals: async () => {
        const user = get().currentUser;
        if (!user || !navigator.onLine) return;
        try {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.accountApprovals(user.id),
            exact: true,
          });
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) {
            void get().handleDeviceRevoked();
          }
        }
      },

      handleDeviceRevoked: async (revokedKid, force = false) => {
        const user = get().currentUser;
        if (!user) return;
        const currentTokens = get().tokens;
        const matchedGroupIds: string[] = [];

        if (revokedKid) {
          const accountKid = await getAccountKeyKid();
          if (accountKid && accountKid === revokedKid) {
            for (const [gid, tok] of Object.entries(currentTokens)) {
              if (isTokenForUser(tok, user.id, true)) {
                matchedGroupIds.push(gid);
              }
            }
          } else {
            for (const [gid, tok] of Object.entries(currentTokens)) {
              if (!isTokenForUser(tok, user.id, true)) continue;
              const gKid = await getCurrentGroupKeyKid(gid);
              if (gKid && gKid === revokedKid) {
                matchedGroupIds.push(gid);
              }
            }
          }
          // Another device was revoked, not this browser (unless 0-group account key matched or forced)
          if (
            !force &&
            matchedGroupIds.length === 0 &&
            !(accountKid && accountKid === revokedKid)
          ) {
            return;
          }
        } else {
          for (const [gid, tok] of Object.entries(currentTokens)) {
            if (isTokenForUser(tok, user.id, true)) {
              matchedGroupIds.push(gid);
            }
          }
        }

        if (!force && matchedGroupIds.length === 0 && !revokedKid) return;

        clearPairingInFlight();
        set((s) => {
          const nextTokens = { ...s.tokens };
          for (const gid of matchedGroupIds) {
            delete nextTokens[gid];
          }
          return {
            currentUser: null,
            accountKeyTrusted: false,
            accountKeyOwnerEmail: null,
            tokens: nextTokens,
            pendingQueue: [],
            pendingNudgeReads: [],
            conflicts: [],
            pendingApprovalRequest: null,
            approvalStatus: null,
            accountPairingCache: null,
            sentNudgeCooldowns: {},
            activeNav: "dashboard" as const,
            activeGroupId: null,
          };
        });
        await clearAllDeviceKeys();
        await clearPersistedQueryCache();
        get().pushToast(
          "This device was revoked from another device. You have been signed out.",
          "error"
        );
      },

      handleAccountDeleted: async () => {
        const hadSession =
          Boolean(get().currentUser) || Object.keys(get().tokens).length > 0;
        if (!hadSession) return;
        await get().switchAccountCleanly();
        get().pushToast("Your account has been permanently deleted.", "info");
      },

      handleGroupKicked: (groupId) => {
        const userId = get().currentUser?.id;
        set((s) => {
          const nextTokens = { ...s.tokens };
          delete nextTokens[groupId];
          const kickedActive =
            s.activeNav === "group" && s.activeGroupId === groupId;
          return {
            pendingQueue: s.pendingQueue.filter((q) => q.groupId !== groupId),
            tokens: nextTokens,
            ...(kickedActive
              ? { activeNav: "dashboard" as const, activeGroupId: null }
              : {}),
          };
        });
        queryClient.removeQueries({ queryKey: ["group", groupId] });
        void invalidateUserGroups(userId);
        get().pushToast("You were removed from this group", "info");
      },

      respondIncomingApproval: async (requestId, action, code) => {
        if (!navigator.onLine) {
          get().pushToast(
            "You are offline — reconnect to approve or deny this sign-in.",
            "error"
          );
          return;
        }
        const user = get().currentUser;
        if (!user) return;
        await api.respondToDeviceApproval(
          requestId,
          action,
          user.id,
          generateNonce(),
          code
        );
        queryClient.setQueryData<IncomingApproval[]>(
          queryKeys.accountApprovals(user.id),
          (prev = []) => prev.filter((r) => r._id !== requestId)
        );
        void queryClient.invalidateQueries({
          queryKey: queryKeys.accountApprovals(user.id),
          exact: true,
        });
        get().pushToast(
          action === "approve"
            ? "New device approved"
            : "Sign-in request denied",
          action === "approve" ? "success" : "info"
        );
      },

      generateAccountLinkUrl: async () => {
        const user = get().currentUser;
        if (!user) {
          throw new Error(
            "Please sign in first before linking another device."
          );
        }
        const res = await api.createAccountLink(user.id, generateNonce());
        return `${window.location.origin}/?accountLink=${res.accountLinkToken}`;
      },

      cancelAccountPairingLink: async () => {
        const user = get().currentUser;
        clearPairingInFlight();
        set({ accountPairingCache: null });
        if (!user || !navigator.onLine) return;
        try {
          await api.cancelAccountLinks(user.id, generateNonce());
        } catch {
          // Best effort: the link still expires server-side after 5 minutes.
        }
      },

      fetchAccountPairingLink: async (forceRefresh = false) => {
        const user = get().currentUser;
        if (!user) {
          throw new Error(
            "Please sign in first before linking another device."
          );
        }

        const cache = get().accountPairingCache;
        if (
          !forceRefresh &&
          cache &&
          cache.userId === user.id &&
          cache.expiresAt - Date.now() > 1000
        ) {
          return { url: cache.url, expiresAt: cache.expiresAt };
        }

        if (
          !forceRefresh &&
          pairingInFlight &&
          pairingInFlight.userId === user.id
        ) {
          return pairingInFlight.promise;
        }

        const seq = ++pairingRequestSeq;
        const requestPromise = (async () => {
          const url = await get().generateAccountLinkUrl();
          const expiresAt = Date.now() + PAIRING_LINK_TTL_MS;
          if (get().currentUser?.id === user.id && seq === pairingRequestSeq) {
            set({
              accountPairingCache: { userId: user.id, url, expiresAt },
            });
          }
          return { url, expiresAt };
        })();

        pairingInFlight = { userId: user.id, seq, promise: requestPromise };
        try {
          return await requestPromise;
        } finally {
          if (pairingInFlight?.seq === seq) {
            pairingInFlight = null;
          }
        }
      },

      completeAccountLink: async (accountLinkToken) => {
        try {
          const pubJwk = await exportAccountPublicKeyJwk();
          const res = await api.completeAccountLink(
            accountLinkToken,
            pubJwk,
            getDeviceLabel()
          );
          await get().hydrateRecoveredSession({
            person: res.person,
            groups: res.groups,
            toastMessage: `All groups linked for ${res.person.name}`,
          });
        } catch (err) {
          get().pushToast(
            err instanceof Error
              ? err.message
              : "Account link expired or invalid",
            "error"
          );
          throw err;
        }
      },

      hydrateRecoveredSession: async ({ person, groups, toastMessage }) => {
        const prevUserId = get().currentUser?.id;
        const switchedAccount = !!prevUserId && prevUserId !== person._id;
        const hasForeignTokens = Object.values(get().tokens).some(
          (t) => !!t.personId && t.personId !== person._id
        );
        if (switchedAccount || hasForeignTokens) {
          await clearPersistedQueryCache();
          clearPairingInFlight();
        }
        set((s) => ({
          currentUser: {
            id: person._id,
            name: person.name,
            email: person.email,
          },
          accountKeyTrusted: true,
          accountKeyOwnerEmail: person.email.trim().toLowerCase(),
          pendingApprovalRequest: null,
          approvalStatus: null,
          tokens: purgeForeignSessionTokens(s.tokens, person._id),
          ...(s.accountPairingCache &&
          s.accountPairingCache.userId !== person._id
            ? { accountPairingCache: null }
            : {}),
          ...(switchedAccount
            ? {
                pendingQueue: [],
                pendingNudgeReads: [],
                conflicts: [],
                accountPairingCache: null,
                sentNudgeCooldowns: {},
                activeNav: "dashboard" as const,
                activeGroupId: null,
              }
            : {}),
        }));
        for (const g of groups) {
          await bindAccountKeyToGroup(g.groupId);
          get().setGroupTokens(g.groupId, {
            keyRegistered: true,
            trustedForAccount: true,
            personId: person._id,
          });
        }
        await invalidateUserGroups(person._id);
        await Promise.all(
          groups.map((g) => invalidateGroupQueries(g.groupId))
        );
        if (toastMessage) {
          get().pushToast(toastMessage, "success");
        }
      },

      pushToast: (message, type = "success") => {
        const id = uid("toast");
        set((s) => {
          // A repeat of a toast that's still showing replaces it (fresh id =
          // fresh timer + re-announcement) instead of stacking copies.
          const rest = s.toasts.filter(
            (t) => !(t.message === message && t.type === type)
          );
          // Keep the stack short; drop the oldest non-error first so an error
          // isn't pushed off screen by later confirmations.
          const next = [...rest, { id, message, type }];
          while (next.length > MAX_VISIBLE_TOASTS) {
            const dropAt = next.findIndex((t) => t.type !== "error");
            next.splice(dropAt === -1 || dropAt === next.length - 1 ? 0 : dropAt, 1);
          }
          return { toasts: next };
        });
        // Auto-dismiss timing lives in <ToastStack> so it can pause while the
        // toast is hovered or focused.
      },

      dismissToast: (id) =>
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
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
        tokens: sanitizeTokensForPersist(state.tokens),
        pendingQueue: state.pendingQueue,
        pendingNudgeReads: state.pendingNudgeReads,
        conflicts: state.conflicts,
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
