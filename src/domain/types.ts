export type ExpenseCategory =
  | "groceries"
  | "utilities"
  | "food"
  | "transport"
  | "stay"
  | "entertainment"
  | "other";

export type SplitMethod = "equal" | "exact" | "percentage" | "shares";

export type NavSection = "dashboard" | "activity" | "friends" | "group" | "devices" | "account";

export interface Person {
  id: string;
  name: string;
  email: string;
  upiId?: string | null;
  /** Server-provided: member has claimed their seat. Undefined on older servers. */
  claimed?: boolean;
  /** The account was deleted (anonymized). Kept only so old ledger rows still add up. */
  deleted?: boolean;
}

export type ExpenseKind = "standard" | "kitty_topup" | "kitty_refund";

export type ExpenseSource = "personal" | "kitty";

export interface KittyLogEntry {
  type: "enabled" | "disabled" | "holder_changed" | "holder_cleared";
  holderId: string | null;
  by: string | null;
  at: string;
}

export interface Group {
  id: string;
  name: string;
  category: string;
  memberIds: string[];
  owner?: string;
  createdAt?: string;
  archivedAt?: string | null;
  isDirect?: boolean;
  kittyEnabled?: boolean;
  kittyHolder?: string | null;
  kittyLog?: KittyLogEntry[];
  /**
   * The account's email isn't verified yet, so this group (which only invited
   * the email) stays locked until the user verifies it.
   */
  emailVerificationRequired?: boolean;
}

export interface LinkedDevice {
  kid: string;
  label: string;
  addedAt: string | null;
}

export interface PasskeyMetadata {
  credentialId: string;
  label: string;
  backedUp: boolean;
  deviceType?: string;
  transports?: string[];
  createdAt: string | null;
  lastUsedAt?: string | null;
}

export interface RecoveryCodesStatus {
  hasCodes: boolean;
  remainingCount: number;
  totalCount: number;
  generatedAt: string | null;
}

export interface ExpenseSplit {
  personId: string;
  name?: string;
  share: number;
  rawValue?: number;
}

export interface ExpenseDispute {
  by: string;
  byName?: string;
  reason: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  paidBy: string;
  createdBy?: string;
  createdByName?: string;
  lastEditedBy?: string;
  date: string; // YYYY-MM-DD or ISO
  category: ExpenseCategory;
  splitMethod: SplitMethod;
  splits: ExpenseSplit[];
  notes?: string;
  disputes?: ExpenseDispute[];
  kind?: ExpenseKind;
  source?: ExpenseSource;
  version?: number;
  createdAt: string;
  /** Server lifecycle: pending/rejected expenses never affect balances. Missing = active. */
  status?: ExpenseStatus;
  /** Named payers who still have to confirm (pending only). */
  pendingPayerIds?: string[];
  rejectedBy?: string;
  rejectedByName?: string;
  rejectedReason?: string;
}

export type ExpenseStatus = "active" | "pending" | "rejected";

export interface PaymentNudge {
  id: string;
  /** Set on notices about a changed expense or undone payment; absent on payment reminders. */
  kind?: NoticeKind;
  expenseId?: string;
  expenseTitle?: string;
  groupId: string;
  groupName?: string;
  from: string;
  fromName?: string;
  to: string;
  toName?: string;
  amount: number;
  message?: string;
  readAt: string | null;
  createdAt: string;
}

export type NoticeKind = "expense_added" | "expense_edited" | "expense_deleted" | "payment_voided";

export type TemplateCadence = "weekly" | "monthly";

export interface RecurringTemplate {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  amountPaise?: number;
  paidBy?: string;
  category: ExpenseCategory;
  splitMethod: SplitMethod;
  splits: { personId: string; share: number }[];
  notes?: string;
  cadence: TemplateCadence;
  dayOfMonth: number;
  nextDueDate: string;
  paused: boolean;
  createdBy?: string;
  createdAt?: string;
}

export interface VapidKeyResponse {
  enabled: boolean;
  publicKey: string | null;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel?: string;
}

export interface ExportDataResponse {
  exportedAt: string;
  profile: {
    id: string;
    name: string;
    email: string;
    upiId: string | null;
    createdAt: string | null;
  };
  devices: LinkedDevice[];
  passkeys: PasskeyMetadata[];
  groups: Record<string, unknown>[];
  expenses: Record<string, unknown>[];
  settlements: Record<string, unknown>[];
}

export interface UnsettledGroupErrorItem {
  groupId: string;
  groupName: string;
  amount: number;
}

export interface DeleteAccountResponse {
  deleted: boolean;
  message?: string;
}

/**
 * Settlement lifecycle (server-authoritative):
 * - pending:   recorded by the payer; balances unchanged until the receiver confirms.
 * - confirmed: applied to balances (legacy rows without a status are confirmed).
 * - rejected / cancelled: never applied.
 * - voided:    was confirmed, then reversed.
 */
export type SettlementStatus =
  | "pending"
  | "confirmed"
  | "rejected"
  | "cancelled"
  | "voided";

export interface Settlement {
  id: string;
  groupId: string;
  from: string;
  to: string;
  amount: number;
  date: string;
  settledAt?: string;
  note?: string;
  /** Missing on legacy rows → treat as "confirmed". */
  status?: SettlementStatus;
  recordedBy?: string;
  confirmedAt?: string | null;
  respondedBy?: string | null;
  rejectionReason?: string | null;
}

export interface DebtEdge {
  from: string;
  to: string;
  amount: number;
}

export interface GroupTokens {
  groupSecret?: string;
  keyRegistered?: boolean;
  trustedForAccount?: boolean;
  personId?: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  type?: "success" | "info" | "error";
}

export interface IncomingApprovalRequest {
  _id: string;
  /** No longer sent by the server: the approver must type the code shown on the new device. */
  code?: string;
  deviceLabel: string;
  createdAt: string;
  expiresAt?: string;
}

export type QueuedMutation = (
  | {
      id: string;
      nonce: string;
      type: "ADD_EXPENSE";
      tempId: string;
      groupId: string;
      payload: {
        description: string;
        amount: number;
        paid_by: string;
        category?: ExpenseCategory;
        expenseDate?: string;
        notes?: string;
        kind?: ExpenseKind;
        source?: ExpenseSource;
        expectedVersion?: number;
        split_details: { id: string; share: number }[];
      };
      createdAt: string;
    }
  | {
      id: string;
      nonce: string;
      type: "UPDATE_EXPENSE";
      groupId: string;
      expenseId: string;
      payload: {
        description: string;
        amount: number;
        paid_by: string;
        category?: ExpenseCategory;
        expenseDate?: string;
        notes?: string;
        kind?: ExpenseKind;
        source?: ExpenseSource;
        expectedVersion?: number;
        split_details: { id: string; share: number }[];
      };
      createdAt: string;
    }
  | {
      id: string;
      nonce: string;
      type: "DELETE_EXPENSE";
      groupId: string;
      expenseId: string;
      expectedVersion?: number;
      createdAt: string;
    }
  | {
      id: string;
      nonce: string;
      type: "RECORD_SETTLEMENT";
      tempId: string;
      groupId: string;
      from?: string;
      /** `from` is only sent when the receiver records a payment they got (confirmed at once). */
      payload: { to: string; amount: number; note?: string; from?: string };
      createdAt: string;
    }
) & {
  /** Consecutive 401s for this item; absent = 0. Optional, so no persist migration. */
  authFailures?: number;
};

export interface SyncConflict {
  id: string;
  mutationType?: "UPDATE_EXPENSE" | "ADD_EXPENSE" | "DELETE_EXPENSE" | "RECORD_SETTLEMENT";
  groupId: string;
  expenseId?: string;
  settlementTo?: string;
  settlementNote?: string;
  reason: "deleted" | "version_mismatch" | "not_found" | "validation_rejected";
  message: string;
  localPayload: {
    description: string;
    amount: number;
    paid_by: string;
    category?: ExpenseCategory;
    expenseDate?: string;
    notes?: string;
    kind?: ExpenseKind;
    source?: ExpenseSource;
    split_details: { id: string; share: number }[];
  };
  currentVersion?: number;
  /** x-nonce of the original queued mutation; reused on Retry so a create that
   * actually landed server-side is replayed instead of duplicated. */
  originalNonce?: string;
  createdAt: string;
}

/** An invite link opened while another account is signed in. */
export interface ExternalInvitePromptPayload {
  groupId?: string;
  groupSecret?: string;
  claimToken?: string;
  linkToken?: string;
  accountLinkToken?: string;
}
