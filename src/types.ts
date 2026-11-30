export type ExpenseCategory =
  | "groceries"
  | "utilities"
  | "food"
  | "transport"
  | "stay"
  | "entertainment"
  | "other";

export type SplitMethod = "equal" | "exact" | "percentage" | "shares";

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
  createdAt?: string;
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
  personToken: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  type?: "success" | "info" | "error";
}

export type QueuedMutation =
  | {
      id: string;
      type: "ADD_EXPENSE";
      tempId: string;
      groupId: string;
      payload: {
        description: string;
        amount: number;
        paid_by: string;
        split_details: { id: string; share: number }[];
      };
      createdAt: string;
    }
  | {
      id: string;
      type: "UPDATE_EXPENSE";
      groupId: string;
      expenseId: string;
      payload: {
        description: string;
        amount: number;
        paid_by: string;
        split_details: { id: string; share: number }[];
      };
      createdAt: string;
    }
  | {
      id: string;
      type: "DELETE_EXPENSE";
      groupId: string;
      expenseId: string;
      createdAt: string;
    }
  | {
      id: string;
      type: "RECORD_SETTLEMENT";
      tempId: string;
      groupId: string;
      payload: { to: string; amount: number; note?: string };
      createdAt: string;
    };
