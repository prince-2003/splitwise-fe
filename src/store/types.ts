import type { OneMoreStep } from "@/contract";
import type { DeviceChoice, RemovableDevice } from "@/domain/deviceLimit";
import type { ExpenseCategory, ExpenseKind, ExpenseSource, GroupTokens, IncomingApprovalRequest, LinkedDevice, NavSection, Person, QueuedMutation, RecurringTemplate, SplitMethod, SyncConflict, TemplateCadence, ToastMessage } from "@/domain/types";

export interface PendingApproval {
  requestId: string;
  code: string;
  pollToken?: string;
}

export type ApprovalStatus = "waiting" | "expired" | "denied" | "no_device";

export type IncomingApproval = IncomingApprovalRequest;

export type SignOutOptions =
  | {
      mode: "full";
      /** Human-readable ways back in, e.g. ["a passkey", "a backup code"]. */
      waysBackIn: string[];
    }
  | { mode: "no_recovery" }
  | { mode: "unavailable"; reason: "offline" | "limited" | "error" };

export type EmailSheetMode = "verify" | "upgrade";

/**
 * An account that stays signed in on this browser after "switch account" (its
 * device key is stashed in IndexedDB), so switching back needs no approval.
 * Holds no secrets: group tokens are only `{ keyRegistered, personId, ... }`.
 */
export interface RememberedAccount {
  id: string;
  name: string;
  email: string;
  upiId?: string | null;
  accountKeyTrusted: boolean;
  tokens: Record<string, GroupTokens>;
  lastUsedAt: number;
}

/** A personal invite (claim) or owner recovery link being accepted. In memory only; never persisted. */
export type PendingClaim = {
  groupId: string;
  /** From the server, e.g. "as***@gmail.com". */
  maskedEmail: string;
  inviteeName?: string;
  /** Set while the user signs in (approval) so the sheet retries the claim, signed. */
  resumeSigned?: boolean;
} & (
  | { claimToken: string; linkToken?: undefined }
  | { linkToken: string; claimToken?: undefined }
);

export interface EmailProofInput {
  /** Bearer secret from POST /users/email-code/verify. Memory only. */
  emailProofToken: string;
  replaceExistingDevices?: boolean;
}

/** `signed_in`: this device is now an account device. `needs_approval`: approve it from another device. */
export type LoginOutcome = "signed_in" | "needs_approval";

export interface UiSlice {
  activeNav: NavSection;
  activeGroupId: string | null;
  simplifyDebts: boolean;
  isOnline: boolean;
  toasts: ToastMessage[];
  setActiveNav: (nav: NavSection, groupId?: string | null) => void;
  setOnlineStatus: (online: boolean) => void;
  /**
   * Which email-code sheet is open (UI-only, never persisted):
   * "verify" = confirm the signed-in account's email, "upgrade" = a group-only
   * device proves its email to become a full account device.
   */
  emailSheet: EmailSheetMode | null;
  openEmailSheet: (mode: EmailSheetMode) => void;
  closeEmailSheet: () => void;
  toggleSimplifyDebts: () => void;

  pushToast: (message: string, type?: ToastMessage["type"]) => void;
  dismissToast: (id: string) => void;
}

export interface SessionSlice {
  currentUser: Person | null;
  accountKeyTrusted: boolean;
  accountKeyOwnerEmail: string | null;
  /**
   * Person id of the account whose key is still in this browser after a
   * "remembered" sign-out, so the key can be revoked if another account signs
   * in here later.
   */
  accountKeyOwnerId: string | null;
  tokens: Record<string, GroupTokens>;
  /** Last known key id of each account on this browser, to remove the dead device after its key is lost. */
  accountKids: Record<string, string>;
  /** The account whose key this browser lost. It stays here, with its unsynced changes, until they sign in again. */
  unconfirmedAccountId: string | null;
  /** Compares the key in this browser with the signed-in account; see `handleKeyLost`. */
  checkAccountKey: () => Promise<void>;
  /** The key is gone or unknown to the server: keep the account and its changes, and ask to confirm it's them. */
  handleKeyLost: () => Promise<void>;
  /** A signed request was refused with DEVICE_REVOKED: a real removal carries a reason, a lost key does not. */
  handleKeyRejected: (err: unknown) => Promise<void>;
  /** Other accounts signed in on this browser, newest first by `lastUsedAt`. */
  rememberedAccounts: Record<string, RememberedAccount>;
  loginUser: (
    name: string,
    email: string,
    proof?: EmailProofInput
  ) => Promise<LoginOutcome>;
  /**
   * Signing in to an existing account: asks the account's trusted devices to approve this
   * device (enumeration-safe on the server). Needs no name. With `oneMoreStep`
   * (the inbox is already proven) nothing is asked until the user picks a step.
   */
  startApprovalSignIn: (email: string, oneMoreStep?: OneMoreStep) => Promise<LoginOutcome>;
  /** The emailed code was right but the account is protected: what it can still use. In memory only. */
  oneMoreStep: OneMoreStep | null;
  /** This browser removed the last device, so sign-in starts at the email code. */
  noDeviceLeft: boolean;
  /** Signed in without a device or passkey: ask whether the old device is still theirs. In memory only. */
  askAboutOldDevice: boolean;
  /** One-tap switch to an account remembered on this browser (no approval). */
  switchToRememberedAccount: (personId: string) => Promise<void>;
  /** Marks the signed-in account's email verified with a `verify_email` proof, then unlocks pending invites. */
  confirmEmailVerification: (emailProofToken: string) => Promise<void>;
  renameCurrentUser: (name: string) => Promise<void>;
  logoutUser: () => Promise<void>;
  /**
   * Wipes this browser's session and keys. Unless `keyRevoked` is set, it first
   * (best effort) drops the push subscription and revokes the key server-side,
   * so the old account isn't left with a dead device entry.
   */
  switchAccountCleanly: (opts?: { keyRevoked?: boolean }) => Promise<void>;
  setGroupTokens: (groupId: string, tokens: Partial<GroupTokens>) => void;
  pruneRemovedGroupTokens: (serverGroupIds: string[]) => void;

  updateMyUpiId: (upiId: string | null) => Promise<void>;

  exportMyData: () => Promise<void>;
  deleteMyAccount: (payload: {
    confirmEmail: string;
    confirmUnsettled?: boolean;
    emailProofToken?: string;
  }) => Promise<void>;

  handleAccountDeleted: () => Promise<void>;
  handleGroupKicked: (groupId: string) => void;
  /**
   * Decides whether this device can be fully signed out: only when the user has
   * another way back in (another trusted device, a passkey, backup codes or a recovery email).
   */
  getSignOutOptions: () => Promise<SignOutOptions>;
  /** Fully signs this device out: revokes its key server-side and wipes it locally. */
  signOutDevice: () => Promise<void>;
  hydrateRecoveredSession: (payload: {
    person: { _id: string; name: string; email: string };
    groups: { groupId: string; groupSecret: string }[];
    toastMessage?: string;
    /** See `askAboutOldDevice`. */
    askAboutOldDevice?: boolean;
    /** Label of the device the server signed out to make room for this one. */
    removedDevice?: string | null;
  }) => Promise<void>;
}

export interface DevicesSlice {
  pendingApprovalRequest: PendingApproval | null;
  approvalStatus: ApprovalStatus | null;
  accountPairingCache: {
    userId: string;
    url: string;
    expiresAt: number;
  } | null;

  /** The account is full: the user is choosing which device this sign-in removes. In memory only. */
  devicePicker: {
    devices: RemovableDevice[];
    busy: boolean;
    choose: (kid: string) => void;
    cancel: () => void;
  } | null;
  /**
   * Runs a sign-in request and, when the account is full, asks which device to remove and sends it
   * again with the choice. Cancelling rejects (see `isDeviceChoiceCancelled`) and sends nothing.
   */
  withDeviceChoice: <T>(run: (choice: DeviceChoice) => Promise<T>) => Promise<T>;

  generateDeviceLinkUrl: (groupId: string) => Promise<string>;
  fetchMyDevices: (groupId: string) => Promise<LinkedDevice[]>;
  revokeDevice: (groupId: string, kid: string) => Promise<void>;
  generateMemberRecoveryUrl: (
    groupId: string,
    targetPersonId: string
  ) => Promise<string>;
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
    code?: string,
    removeKid?: string
  ) => Promise<void>;
  handleDeviceRevoked: (
    revokedKid?: string,
    force?: boolean,
    reason?: string
  ) => Promise<void>;
  generateAccountLinkUrl: () => Promise<string>;
  /** Kills the live pairing link on the server (best effort) and locally. */
  cancelAccountPairingLink: () => Promise<void>;
  fetchAccountPairingLink: (
    forceRefresh?: boolean
  ) => Promise<{ url: string; expiresAt: number }>;
  completeAccountLink: (accountLinkToken: string) => Promise<void>;
}

export type HeldChanges = Pick<QueueSlice, "pendingQueue" | "conflicts">;

export interface QueueSlice {
  pendingQueue: QueuedMutation[];
  conflicts: SyncConflict[];
  /**
   * Unsynced changes of accounts the device limit signed out here, by person id.
   * Sent only after that same account signs in on this device again.
   */
  heldChanges: Record<string, HeldChanges>;

  isSyncingQueue: boolean;
  syncingGroupIds: string[];
  flushQueue: () => Promise<void>;
  /** Internal: flush body, run while holding the cross-tab queue lock. */
  _flushQueueLocked: () => Promise<void>;
  resolveConflict: (
    conflictId: string,
    action: "recreate" | "overwrite" | "discard"
  ) => Promise<void>;
}

export interface NudgesSlice {
  /**
   * Reminder ids marked read locally but not yet confirmed by the server
   * (offline, or the request failed on the network). Persisted so a reload or
   * refetch doesn't resurrect a reminder the user already settled/dismissed.
   */
  pendingNudgeReads: string[];
  sentNudgeCooldowns: Record<string, number>;

  sendNudge: (
    groupId: string,
    payload: { to: string; message?: string }
  ) => Promise<boolean>;
  markNudgeRead: (nudgeId: string) => Promise<void>;
  flushNudgeReads: () => Promise<void>;
}

export interface LedgerSlice {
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
}

export interface GroupsSlice {
  /** Claim link being accepted (in memory). */
  pendingClaim: PendingClaim | null;
  setPendingClaim: (claim: PendingClaim | null) => void;
  /**
   * Accepts the pending claim. Signed with the account key when this device is
   * signed in; otherwise needs `emailProofToken` for the invitee's inbox. A recovery link always needs it.
   */
  completeClaim: (opts?: {
    emailProofToken?: string;
    replaceExistingDevices?: boolean;
  }) => Promise<void>;
  /** Group to join automatically once the user has signed in (id only; the secret is already a guest secret). */
  pendingJoinGroupId: string | null;
  setPendingJoinGroupId: (groupId: string | null) => void;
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
  createGroup: (payload: {
    name: string;
    category: string;
    members: { name: string; email: string }[];
  }) => Promise<string>;

  addFriend: (name: string, email: string) => Promise<void>;
  ensureDirectGroup: (friendId: string, friendHint?: Person) => Promise<string>;
}

export interface MembersSlice {
  addMemberToGroup: (
    groupId: string,
    name: string,
    email: string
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
  kickMember: (groupId: string, targetPersonId: string) => Promise<void>;
}

export interface AppStore
  extends UiSlice,
    SessionSlice,
    DevicesSlice,
    QueueSlice,
    NudgesSlice,
    LedgerSlice,
    GroupsSlice,
    MembersSlice {}
