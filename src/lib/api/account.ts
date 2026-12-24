import type { DeleteAccountResponse, ExportDataResponse } from "@/domain/types";
import { BASE, fetch, buildSignedAccountHeaders, handleJson } from "@/lib/api/http";

export const accountApi = {
  // GDPR Data Export & Account Erasure
  async exportMyData(personId: string, nonce: string) {
    const apiPath = "/users/me/export";
    const headers = await buildSignedAccountHeaders(
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "GET",
      headers,
      cache: "no-store",
      // A large export on a slow connection outlasts the usual read limit.
      signal: AbortSignal.timeout(5 * 60_000),
    });
    return handleJson<ExportDataResponse>(res);
  },

  async deleteMyAccount(
    payload: { confirmEmail: string; confirmUnsettled?: boolean; emailProofToken?: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = "/users/me";
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedAccountHeaders(
      "DELETE",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "DELETE",
      headers,
      body: bodyString,
    });
    return handleJson<DeleteAccountResponse>(res);
  },
};
