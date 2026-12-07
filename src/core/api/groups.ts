import { BASE, fetch, buildHeaders, buildSignedGroupHeaders, buildSignedAccountHeaders, handleJson } from "@/core/api/http";
import type { RawUserGroup, RawGroupDetail } from "@/core/api/types";

export const groupsApi = {
  async getUserGroups(personId: string, nonce: string) {
    const apiPath = "/users/me/groups";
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
    const data = await handleJson<RawUserGroup[] | null>(res);
    return data ?? [];
  },

  async getGroup(
    groupId: string,
    opts?: { personId?: string; nonce?: string; groupSecret?: string }
  ) {
    const apiPath = `/groups/${groupId}`;
    const headers =
      opts?.personId && opts?.nonce
        ? await buildSignedGroupHeaders(
            groupId,
            "GET",
            apiPath,
            "",
            opts.personId,
            opts.nonce,
            opts.groupSecret
          )
        : buildHeaders(opts?.groupSecret);
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "GET",
      headers,
    });
    return handleJson<RawGroupDetail>(res);
  },

  async createGroup(
    payload: {
      name: string;
      category: string;
      members: { name: string; email: string }[];
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = "/groups";
    const bodyString = JSON.stringify(payload);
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
    return handleJson<{
      group: {
        _id: string;
        name: string;
        category: string;
        members: string[];
        createdAt: string;
      };
      groupSecret: string;
      groupSecretExpiresAt?: string | null;
      claimTokens?: Record<string, string>;
      claimTokenExpiresAt?: string | null;
    }>(res);
  },

  async ensureDirectGroup(
    friendId: string,
    personId: string,
    nonce: string,
    friendEmail?: string
  ) {
    const apiPath = "/groups/direct";
    const bodyString = JSON.stringify({
      friendId,
      ...(friendEmail ? { friendEmail } : {}),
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
    return handleJson<{
      group: RawUserGroup;
      groupSecret: string;
      claimToken?: string | null;
      claimTokenExpiresAt?: string | null;
      created: boolean;
    }>(res);
  },

  async transferGroupOwnership(
    groupId: string,
    newOwnerId: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/owner`;
    const bodyString = JSON.stringify({ newOwnerId });
    const headers = await buildSignedGroupHeaders(
      groupId,
      "PATCH",
      apiPath,
      bodyString,
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "PATCH",
      headers,
      body: bodyString,
    });
    return handleJson<RawGroupDetail>(res);
  },

  async updateGroup(
    groupId: string,
    payload: {
      name?: string;
      category?: string;
      kittyEnabled?: boolean;
      kittyHolder?: string | null;
    },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}`;
    const bodyString = JSON.stringify(payload);
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<RawGroupDetail>(res);
  },

  async archiveGroup(
    groupId: string,
    archived: boolean,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/archive`;
    const bodyString = JSON.stringify({ archived });
    const headers = await buildSignedGroupHeaders(
      groupId,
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
    return handleJson<RawGroupDetail>(res);
  },

  async leaveGroup(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/leave`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
    });
    return handleJson<void>(res);
  },

};
