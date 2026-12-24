import type { DeviceChoice } from "@/domain/deviceLimit";
import { BASE, fetch, buildHeaders, buildSignedAccountHeaders, buildSignedGroupHeaders, handleJson } from "@/lib/api/http";
import type { RawGroupDetail } from "@/lib/api/types";

export const membersApi = {
  async joinGroup(
    groupId: string,
    payload: {
      name: string;
      email: string;
      publicKeyJwk: JsonWebKey;
      deviceLabel?: string;
    },
    groupSecret: string,
    /**
     * Sign the join with the account key (body key = signing key). The backend
     * then only accepts the signer's own email and grants account trust.
     */
    signedAs?: { personId: string; nonce: string }
  ) {
    const apiPath = `/groups/${groupId}/join`;
    const bodyString = JSON.stringify(payload);
    const headers = signedAs
      ? {
          ...(await buildSignedAccountHeaders(
            "POST",
            apiPath,
            bodyString,
            signedAs.personId,
            signedAs.nonce
          )),
          "x-group-secret": groupSecret,
        }
      : buildHeaders(groupSecret);
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<{
      personId: string;
      person: { _id: string; name: string; email: string };
      trustedForAccount?: boolean;
      group?: RawGroupDetail | null;
    }>(res);
  },

  async addMemberToGroup(
    groupId: string,
    member: { name: string; email: string },
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members`;
    const bodyString = JSON.stringify({ member });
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
    return handleJson<{
      group: {
        _id: string;
        name: string;
        category: string;
        owner?: string;
        members: { _id: string; name: string; upiId?: string | null }[];
        /** false once a 1:1 ledger was converted into a group by this add. */
        isDirect?: boolean;
      };
      claimToken: string | null;
      claimTokenExpiresAt?: string | null;
    }>(res);
  },

  /** Issues a fresh one-time claim link token for a teammate who has not claimed their seat yet. */
  async inviteMember(
    groupId: string,
    targetPersonId: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}/invite`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{
      claimToken: string | null;
      expiresAt: string | null;
      message?: string;
    }>(res);
  },

  /** Who a claim link is for (masked email) before claiming. 404 = backend predates previews. */
  async previewClaim(groupId: string, claimToken: string, groupSecret: string) {
    const res = await fetch(`${BASE}/groups/${groupId}/claim/preview`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify({ claimToken }),
    });
    return handleJson<{
      personId: string;
      name: string;
      maskedEmail: string;
      expiresAt?: string | null;
    }>(res);
  },

  /**
   * A claim link only says which seat. Identity comes from either a SIGNED
   * request (`opts.signedAs`: trusted account key, body key = signing key) or
   * an `emailProofToken` for the invitee's inbox.
   */
  async claimMemberToken(
    groupId: string,
    claimToken: string,
    groupSecret: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel?: string,
    opts: {
      emailProofToken?: string;
      replaceExistingDevices?: boolean;
      signedAs?: { personId: string; nonce: string };
    } & DeviceChoice = {}
  ) {
    const apiPath = `/groups/${groupId}/claim`;
    const bodyString = JSON.stringify({
      claimToken,
      publicKeyJwk,
      deviceLabel,
      ...(opts.emailProofToken ? { emailProofToken: opts.emailProofToken } : {}),
      ...(opts.replaceExistingDevices ? { replaceExistingDevices: true } : {}),
      canChooseDevice: opts.canChooseDevice,
      removeKid: opts.removeKid,
    });
    const headers = opts.signedAs
      ? {
          ...(await buildSignedAccountHeaders(
            "POST",
            apiPath,
            bodyString,
            opts.signedAs.personId,
            opts.signedAs.nonce
          )),
          "x-group-secret": groupSecret,
        }
      : buildHeaders(groupSecret);
    const res = await fetch(`${BASE}${apiPath}`, {
      method: "POST",
      headers,
      body: bodyString,
    });
    return handleJson<{
      status?: "claimed";
      personId: string;
      person?: { _id: string; name: string; email: string };
      trustedForAccount?: boolean;
      groups?: { groupId: string; groupSecret: string }[];
      emailVerified?: boolean;
      replacedDevices?: boolean;
    }>(res);
  },

  async getInviteSecret(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/invite`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<{ groupSecret: string; expiresAt?: string | null }>(res);
  },

  async rotateInviteSecret(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/invite/rotate`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ groupSecret: string; expiresAt?: string | null }>(res);
  },

  async createDeviceLink(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/devices/link`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ linkToken: string; expiresAt: string }>(res);
  },

  async completeDeviceLink(
    groupId: string,
    linkToken: string,
    groupSecret: string,
    publicKeyJwk: JsonWebKey,
    deviceLabel?: string,
    choice?: DeviceChoice,
    /** Code proof (purpose group_recovery); only for a link the group owner made. */
    emailProofToken?: string
  ) {
    const res = await fetch(`${BASE}/groups/${groupId}/devices/complete`, {
      method: "POST",
      headers: buildHeaders(groupSecret),
      body: JSON.stringify({ linkToken, publicKeyJwk, deviceLabel, emailProofToken, ...choice }),
    });
    return handleJson<{
      personId: string;
      person: { _id: string; name: string; email: string };
      trustedForAccount?: boolean;
      removedDevice?: string | null;
    }>(res);
  },

  async getMyDevices(groupId: string, personId: string, nonce: string) {
    const apiPath = `/groups/${groupId}/devices`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "GET",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "GET", headers });
    return handleJson<{ kid: string; label: string; addedAt: string | null }[]>(res);
  },

  async revokeDevice(
    groupId: string,
    kid: string,
    personId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/devices/${kid}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      personId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

  async recoverMemberDevice(
    groupId: string,
    targetPersonId: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}/recover`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "POST",
      apiPath,
      "",
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "POST", headers });
    return handleJson<{ linkToken: string; expiresAt: string }>(res);
  },

  async kickGroupMember(
    groupId: string,
    targetPersonId: string,
    ownerPersonId: string,
    nonce: string
  ) {
    const apiPath = `/groups/${groupId}/members/${targetPersonId}`;
    const headers = await buildSignedGroupHeaders(
      groupId,
      "DELETE",
      apiPath,
      "",
      ownerPersonId,
      nonce
    );
    const res = await fetch(`${BASE}${apiPath}`, { method: "DELETE", headers });
    return handleJson<void>(res);
  },

};
