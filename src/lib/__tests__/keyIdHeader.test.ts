import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HEADER_KEY_ID, HEADER_SIGNATURE, buildCanonicalRequest } from "@/contract";
import {
  buildSignedAccountHeaders,
  buildSignedGroupHeaders,
} from "@/lib/api/http";
import {
  clearAllDeviceKeys,
  computeKidFromJwk,
  exportAccountPublicKeyJwk,
  getAccountKeyKid,
  getCurrentGroupKeyKid,
  prepareGroupKeyForRegistration,
  sha256Hex,
} from "@/lib/deviceAuth";
import { connectDeviceAuthWs } from "@/lib/deviceAuthWs";
import vectors from "@/contract/vectors.json";

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function verifies(jwk: JsonWebKey, sigB64: string, canonical: string) {
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"]
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    b64ToBytes(sigB64),
    new TextEncoder().encode(canonical)
  );
}

describe("x-key-id on signed requests", () => {
  beforeEach(async () => {
    await clearAllDeviceKeys();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("matches the shared backend kid vectors (sha256(`x:y`)[0..16])", async () => {
    expect(vectors.kid.length).toBeGreaterThan(0);
    for (const v of vectors.kid) {
      expect(await computeKidFromJwk({ x: v.x, y: v.y })).toBe(v.kid);
    }
  });

  it("account-signed headers carry x-key-id equal to the account key kid, and it is not signed", async () => {
    const jwk = await exportAccountPublicKeyJwk();
    const kid = await getAccountKeyKid();
    expect(kid).toMatch(/^[0-9a-f]{16}$/);

    const body = JSON.stringify({ a: 1 });
    const headers = await buildSignedAccountHeaders("POST", "/users/me/x", body, "p1", "nonce-1");
    expect(headers[HEADER_KEY_ID]).toBe(kid);
    expect(headers["x-key-id"]).toBe(kid);

    // The signature covers the unchanged canonical string (no kid in it).
    const canonical = buildCanonicalRequest({
      method: "POST",
      apiPath: "/users/me/x",
      timestamp: headers["x-timestamp"],
      nonce: "nonce-1",
      bodyHash: await sha256Hex(body),
    });
    expect(await verifies(jwk, headers[HEADER_SIGNATURE], canonical)).toBe(true);
  });

  it("group-signed headers carry x-key-id for that group's key", async () => {
    const jwk = await prepareGroupKeyForRegistration("grp-1");
    const headers = await buildSignedGroupHeaders("grp-1", "GET", "/groups/grp-1", "", "p1", "n-2");
    expect(headers["x-key-id"]).toBe(await getCurrentGroupKeyKid("grp-1"));
    expect(headers["x-key-id"]).toBe(await computeKidFromJwk(jwk));
  });

  describe("WebSocket auth message", () => {
    class FakeWebSocket {
      static OPEN = 1;
      static instances: FakeWebSocket[] = [];
      readyState = 1;
      sent: string[] = [];
      onopen: (() => void | Promise<void>) | null = null;
      onmessage: unknown = null;
      onclose: unknown = null;
      onerror: unknown = null;
      constructor() {
        FakeWebSocket.instances.push(this);
      }
      send(data: string) {
        this.sent.push(data);
      }
      close() {}
    }

    beforeEach(() => {
      FakeWebSocket.instances = [];
      vi.stubGlobal("WebSocket", FakeWebSocket);
    });

    it("includes kid for account-scoped auth", async () => {
      await exportAccountPublicKeyJwk();
      const kid = await getAccountKeyKid();
      const stop = connectDeviceAuthWs({ personId: "person-1" } as never);
      const sock = FakeWebSocket.instances[0];
      await sock.onopen?.();
      stop();

      const msg = JSON.parse(sock.sent[0]);
      expect(msg.type).toBe("auth_device");
      expect(msg.personId).toBe("person-1");
      expect(msg.kid).toBe(kid);
      expect(typeof msg.signature).toBe("string");
    });

    it("includes kid for group-scoped (proof) auth", async () => {
      await prepareGroupKeyForRegistration("grp-ws");
      // The key is in the account slot too, but the server knows it for this group only.
      const stop = connectDeviceAuthWs({
        personId: "person-2",
        proof: { groupId: "grp-ws", groupSecret: "s" },
      } as never);
      const sock = FakeWebSocket.instances[0];
      await sock.onopen?.();
      stop();

      const msg = JSON.parse(sock.sent[0]);
      expect(msg.groupId).toBe("grp-ws");
      expect(msg.kid).toBe(await getCurrentGroupKeyKid("grp-ws"));
    });

    it("sends no signature while only watching an approval request", async () => {
      await exportAccountPublicKeyJwk();
      const stop = connectDeviceAuthWs({ personId: "", watchOnly: true, watchRequestId: "r1" } as never);
      const sock = FakeWebSocket.instances[0];
      await sock.onopen?.();
      stop();
      expect(sock.sent.map((m) => JSON.parse(m).type)).toEqual(["watch_request"]);
    });

    it("passes on why the server removed this device", async () => {
      const onDeviceRevoked = vi.fn();
      connectDeviceAuthWs({ personId: "person-1", onDeviceRevoked } as never);
      const sock = FakeWebSocket.instances[0] as unknown as {
        onmessage: (e: { data: string }) => void;
      };
      sock.onmessage({
        data: JSON.stringify({ type: "device:revoked", kid: "k1", reason: "max_devices_evicted" }),
      });
      await vi.waitFor(() =>
        expect(onDeviceRevoked).toHaveBeenCalledWith("k1", "max_devices_evicted")
      );
    });
  });
});
