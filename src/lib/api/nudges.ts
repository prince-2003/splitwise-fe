import type { PushSubscriptionPayload, VapidKeyResponse } from "@/domain/types";
import { BASE, fetch, buildSignedGroupHeaders, buildSignedAccountHeaders, handleJson } from "@/lib/api/http";
import type { RawPaymentNudge } from "@/lib/api/types";

export const nudgesApi = {
  // Payment Nudges & Web Push Subscriptions
  async sendNudge(
    groupId: string,
    payload: { to: string; message?: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/nudges`;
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
    return handleJson<RawPaymentNudge | { nudge?: RawPaymentNudge; message?: string }>(res);
  },

  async listMyNudges(personId: string, nonce: string) {
    const apiPath = "/users/me/nudges";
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
    });
    const data = await handleJson<
      | RawPaymentNudge[]
      | { items?: RawPaymentNudge[]; nudges?: RawPaymentNudge[]; notices?: RawPaymentNudge[] }
      | null
    >(res);
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.nudges)) return [...data.nudges, ...(data.notices ?? [])];
    return [];
  },

  async getNudges(personId: string, nonce: string) {
    return nudgesApi.listMyNudges(personId, nonce);
  },

  async markNudgeRead(nudgeId: string, personId: string, nonce: string) {
    const apiPath = `/users/me/nudges/${nudgeId}/read`;
    const bodyString = "{}";
    const headers = await buildSignedAccountHeaders(
      "PATCH",
      apiPath,
      bodyString,
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PATCH",
      headers,
      body: bodyString,
    });
    return handleJson<{ readAt?: string } | RawPaymentNudge | void>(res);
  },

  async getVapidKey() {
    const res = await fetch(`${BASE}/users/push/vapid-key`, {
      method: "GET",
      cache: "no-store",
    });
    return handleJson<VapidKeyResponse>(res);
  },

  async subscribePush(
    subscription: PushSubscriptionPayload | PushSubscriptionJSON,
    personId: string,
    nonce: string,
    deviceLabel?: string
  ) {
    const apiPath = "/users/me/push-subscribe";
    const endpoint = subscription.endpoint ?? "";
    const keys = subscription.keys ?? {};
    const resolvedLabel =
      "deviceLabel" in subscription && subscription.deviceLabel
        ? subscription.deviceLabel
        : deviceLabel;
    const bodyString = JSON.stringify({
      endpoint,
      keys: {
        p256dh: keys.p256dh ?? "",
        auth: keys.auth ?? "",
      },
      ...(resolvedLabel ? { deviceLabel: resolvedLabel } : {}),
    });
    const headers = await buildSignedAccountHeaders(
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
    return handleJson<{ subscribed?: boolean; count?: number }>(res);
  },

  async unsubscribePush(endpoint: string, personId: string, nonce: string) {
    const apiPath = "/users/me/push-subscribe";
    const bodyString = JSON.stringify({ endpoint });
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
    return handleJson<{ unsubscribed?: boolean } | void>(res);
  },

};
