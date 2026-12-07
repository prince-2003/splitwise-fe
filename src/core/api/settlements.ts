import type { PaginatedResponse } from "@/core/api/http";
import { BASE, fetch, buildSignedGroupHeaders, handleJson } from "@/core/api/http";
import type { RawSettlementHistoryItem, RawSettlementRecord } from "@/core/api/types";

export const settlementsApi = {
  // Settlements
  async getSettlementHistory(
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
    const apiPath = `/groups/${groupId}/settlements/history?${params.toString()}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<PaginatedResponse<RawSettlementHistoryItem>>(res);
  },

  async voidSettlement(
    groupId: string,
    settlementId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements/${settlementId}`;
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

  /**
   * Debtor shape `{to, amount}` → pending until `to` confirms.
   * Creditor shape `{from, to: <self>, amount}` → confirmed immediately.
   */
  async recordSettlement(
    groupId: string,
    payload: { to: string; amount: number; note?: string; from?: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements`;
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
    return handleJson<RawSettlementRecord>(res);
  },

  /** Receiver confirms a pending settlement (balances applied server-side). */
  async confirmSettlement(
    groupId: string,
    settlementId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements/${settlementId}/confirm`;
    const bodyString = "{}";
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
    return handleJson<RawSettlementRecord>(res);
  },

  /** Receiver rejects a pending settlement (no balance change). */
  async rejectSettlement(
    groupId: string,
    settlementId: string,
    payload: { reason?: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/settlements/${settlementId}/reject`;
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
    return handleJson<RawSettlementRecord>(res);
  },

};
