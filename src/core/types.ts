export type ExpenseCategory =
  | "groceries"
  | "utilities"
  | "food"
  | "transport"
  | "stay"
  | "entertainment"
  | "other";

export type SplitMethod = "equal" | "exact" | "percentage" | "shares";

export type NavSection = "dashboard" | "activity" | "friends" | "group" | "devices";

export interface Person {
  id: string;
  name: string;
  email: string;
}

export interface Group {
  id: string;
  name: string;
  category: string;
  memberIds: string[];
  owner?: string;
  createdAt?: string;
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

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  paidBy: string;
  date: string; // YYYY-MM-DD or ISO
  category: ExpenseCategory;
  splitMethod: SplitMethod;
  splits: ExpenseSplit[];
  notes?: string;
  version?: number;
  createdAt: string;
}

export interface Settlement {
  id: string;
  groupId: string;
  from: string;
  to: string;
  amount: number;
  date: string;
  note?: string;
}

export interface DebtEdge {
  from: string;
  to: string;
  amount: number;
}

export interface GroupTokens {
  groupSecret: string;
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
  code: string;
  deviceLabel: string;
  createdAt: string;
}

export type QueuedMutation =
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
      payload: { to: string; amount: number; note?: string };
      createdAt: string;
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
    split_details: { id: string; share: number }[];
  };
  currentVersion?: number;
  createdAt: string;
}
