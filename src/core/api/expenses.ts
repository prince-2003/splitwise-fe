import type { PaginatedResponse } from "@/core/api/http";
import type { ExpenseCategory, ExpenseKind, ExpenseSource } from "@/core/types";
import { BASE, fetch, buildSignedGroupHeaders, handleJson } from "@/core/api/http";
import type { RawExpense } from "@/core/api/types";

export const expensesApi = {
  // Expenses & Balances
  async getGroupExpenses(
    groupId: string,
    personId: string,
    nonce: string,
    opts?: { limit?: number; before?: string }
  ) {
    const params = new URLSearchParams({
      paginated: "1",
      limit: String(opts?.limit ?? 50),
    });
    if (opts?.before) params.set("before", opts.before);
    const apiPath = `/groups/${groupId}/expenses?${params.toString()}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<PaginatedResponse<RawExpense>>(res);
  },

  async getGroupBalances(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/balances`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<
      { person: { _id: string; name: string } | null; balance: number }[]
    >(res);
  },

  async getGroupSettlements(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/settlements`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<unknown[]>(res);
  },

  async addExpense(
    groupId: string,
    payload: {
      description: string;
      amount: number;
      paid_by: string;
      category?: ExpenseCategory;
      expenseDate?: string;
      notes?: string;
      kind?: ExpenseKind;
      source?: ExpenseSource;
      split_details: { id: string; share: number }[];
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<{ _id?: string }>(res);
  },

  async updateExpense(
    groupId: string,
    expenseId: string,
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
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
      "PUT",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PUT",
      headers,
      body: bodyString,
    });
    return handleJson<unknown>(res);
  },

  async disputeExpense(
    groupId: string,
    expenseId: string,
    reason: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/dispute`;
    const bodyString = JSON.stringify({ reason });
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<unknown>(res);
  },

  /** A named payer confirms a pending expense (the last confirmation applies balances). */
  async confirmExpense(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string,
    expectedVersion?: number
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/confirm`;
    const bodyString = JSON.stringify(expectedVersion !== undefined ? { expectedVersion } : {});
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<unknown>(res);
  },

  /** A named payer rejects a pending expense; it never affects balances. */
  async rejectExpense(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string,
    reason?: string,
    expectedVersion?: number
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/reject`;
    const payload: Record<string, unknown> = {};
    if (reason && reason.trim()) payload.reason = reason.trim();
    if (expectedVersion !== undefined) payload.expectedVersion = expectedVersion;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<unknown>(res);
  },

  async clearExpenseDispute(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/expenses/${expenseId}/dispute`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
    });
    return handleJson<void>(res);
  },

  async deleteExpense(
    groupId: string,
    expenseId: string,
    personId: string,
    nonce: string,
    expectedVersion?: number
  ) {
    const qs =
      expectedVersion !== undefined
        ? `?expectedVersion=${encodeURIComponent(String(expectedVersion))}`
        : "";
    const apiPath = `/groups/${groupId}/expenses/${expenseId}${qs}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
    });
    return handleJson<void>(res);
  },

};
