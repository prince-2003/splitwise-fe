import type { ExpenseCategory, ExpenseKind, ExpenseSource, NoticeKind, SplitMethod, TemplateCadence } from "@/domain/types";

export interface RawMember {
  _id: string;
  name: string;
  email?: string;
  upiId?: string | null;
  /** Server-provided: member has claimed their seat (device key or account). Undefined on older servers. */
  claimed?: boolean;
  /** Server-provided: the account was deleted and anonymized. Undefined on older servers. */
  deleted?: boolean;
}

export interface RawUserGroup {
  _id: string;
  name: string;
  category?: string;
  owner?: string;
  members: RawMember[];
  createdAt?: string;
  archivedAt?: string | null;
  isDirect?: boolean;
  kittyEnabled?: boolean;
  kittyHolder?: string | null;
  kittyLog?: import("@/domain/types").KittyLogEntry[];
  /** Locked until the account verifies its email; members' UPI IDs are omitted. */
  emailVerificationRequired?: boolean;
}

export interface RawGroupDetail {
  _id: string;
  name: string;
  category?: string;
  owner?: string;
  members: RawMember[];
  createdAt?: string;
  archivedAt?: string | null;
  isDirect?: boolean;
  kittyEnabled?: boolean;
  kittyHolder?: string | null;
  kittyLog?: import("@/domain/types").KittyLogEntry[];
}

export interface RawExpenseDispute {
  by?: string | { _id: string; name?: string };
  person?: string | { _id: string; name?: string };
  byName?: string;
  reason: string;
  createdAt: string;
}

export interface RawExpense {
  _id: string;
  description: string;
  amount: number;
  paid_by: { _id: string; name: string; email?: string; upiId?: string | null };
  created_by?: string | { _id: string; name?: string };
  createdBy?: string | { _id: string; name?: string };
  createdByName?: string;
  last_edited_by?: string | { _id: string; name?: string };
  lastEditedBy?: string | { _id: string; name?: string };
  category?: ExpenseCategory;
  expenseDate?: string;
  notes?: string;
  disputes?: RawExpenseDispute[];
  kind?: ExpenseKind;
  source?: ExpenseSource;
  split_details: { id: string; name?: string; share: number }[];
  group: string;
  version?: number;
  createdAt: string;
  status?: "active" | "pending" | "rejected";
  pendingPayerIds?: string[];
  rejectedBy?: string | { _id: string; name?: string } | null;
  rejectedReason?: string | null;
}

export interface RawPaymentNudge {
  _id: string;
  /** Set on notices about a changed expense or undone payment; absent on payment reminders. */
  kind?: NoticeKind;
  expenseId?: string;
  expenseTitle?: string;
  group: string | { _id: string; name?: string };
  groupName?: string;
  from: string | { _id: string; name?: string };
  fromName?: string;
  to: string | { _id: string; name?: string };
  toName?: string;
  amount: number;
  message?: string;
  readAt?: string | null;
  createdAt: string;
}

export interface RawRecurringTemplate {
  _id: string;
  group: string;
  title?: string;
  description?: string;
  amount: number;
  amountPaise?: number;
  paid_by?: string | { _id: string; name?: string };
  category?: ExpenseCategory;
  splitMethod?: SplitMethod;
  split_details: { id: string | { _id: string; name?: string }; share: number; sharePaise?: number }[];
  notes?: string;
  cadence?: TemplateCadence;
  dayOfMonth: number;
  nextDueDate: string;
  paused?: boolean;
  createdBy?: string;
  createdAt?: string;
}

export interface RawSettlementHistoryItem {
  _id: string;
  from: { _id: string; name: string; email?: string };
  to: { _id: string; name: string; email?: string };
  amount: number;
  note?: string;
  settledAt: string;
  /** Absent on legacy rows (= confirmed). */
  status?: "pending" | "confirmed" | "rejected" | "cancelled" | "voided";
  recordedBy?: string | null;
  confirmedAt?: string | null;
  respondedBy?: string | null;
  respondedAt?: string | null;
  rejectionReason?: string | null;
}

/** POST /settlements, /confirm and /reject responses. */
export interface RawSettlementRecord {
  _id: string;
  status?: RawSettlementHistoryItem["status"];
  amount: number;
  from: string;
  to: string;
}

export interface RawPendingApproval {
  _id: string;
  code?: string;
  deviceLabel: string;
  createdAt: string;
  expiresAt?: string;
}

export interface RawAccountDevice {
  kid: string;
  legacyKid?: string;
  label: string;
  addedAt: string | null;
  groupCount?: number;
}

