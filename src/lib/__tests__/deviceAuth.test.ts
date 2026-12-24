import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_KEY_SLOT,
  bindAccountKeyToGroup,
  clearAllDeviceKeys,
  exportAccountPublicKeyJwk,
  exportGroupPublicKeyJwk,
  generateNonce,
  getAccountKeyKid,
  getCurrentGroupKeyKid,
  getDeviceLabel,
  getOrCreateGroupKeyPair,
  hasAccountKey,
  MissingDeviceKeyError,
  prepareGroupKeyForRegistration,
  readAccountKid,
  sha256Hex,
  signAccountRequest,
  signDeviceRequest,
  signDeviceRequestWithKid,
  syncGroupKeyToAccount,
} from "@/lib/deviceAuth";

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importEcdsaVerifyKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"]
  );
}

describe("deviceAuth", () => {
  beforeEach(async () => {
    await clearAllDeviceKeys();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generateNonce returns unique UUID v4 strings", () => {
    const n1 = generateNonce();
    const n2 = generateNonce();
    const uuidV4 =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    expect(n1).toMatch(uuidV4);
    expect(n2).toMatch(uuidV4);
    expect(n1).not.toBe(n2);
  });

  it("getDeviceLabel formats browser and OS from navigator.userAgent", () => {
    const uaSpy = vi.spyOn(navigator, "userAgent", "get");

    uaSpy.mockReturnValue(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36"
    );
    expect(getDeviceLabel()).toBe("Chrome · Windows");

    uaSpy.mockReturnValue(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0"
    );
    expect(getDeviceLabel()).toBe("Edge · Windows");

    uaSpy.mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"
    );
    expect(getDeviceLabel()).toBe("Safari · iOS");

    uaSpy.mockReturnValue(
      "Mozilla/5.0 (X11; Linux x86_64; rv:123.0) Gecko/20100101 Firefox/123.0"
    );
    expect(getDeviceLabel()).toBe("Firefox · Linux");

    uaSpy.mockReturnValue("CustomClient/1.0");
    expect(getDeviceLabel()).toBe("Browser · Linux");
  });

  it("generates non-extractable P-256 keys and reuses account key across groups", async () => {
    expect(ACCOUNT_KEY_SLOT).toBe("__account__");
    expect(await hasAccountKey()).toBe(false);

    const jwkGroup1 = await prepareGroupKeyForRegistration("group-1");
    expect(jwkGroup1.kty).toBe("EC");
    expect(jwkGroup1.crv).toBe("P-256");
    expect(await hasAccountKey()).toBe(true);

    const kpAccount = await getOrCreateGroupKeyPair(ACCOUNT_KEY_SLOT);
    expect(kpAccount.privateKey.extractable).toBe(false);

    const jwkGroup2 = await prepareGroupKeyForRegistration("group-2");
    expect(jwkGroup2.x).toBe(jwkGroup1.x);
    expect(jwkGroup2.y).toBe(jwkGroup1.y);

    await bindAccountKeyToGroup("group-3");
    const jwkGroup3 = await exportGroupPublicKeyJwk("group-3");
    const jwkAccount = await exportAccountPublicKeyJwk();
    expect(jwkGroup3.x).toBe(jwkAccount.x);
    expect(jwkGroup3.y).toBe(jwkAccount.y);
  });

  it("signing and binding never create a key; only sign-in does", async () => {
    await expect(signAccountRequest("GET", "/x", "n", "")).rejects.toBeInstanceOf(MissingDeviceKeyError);
    await expect(signDeviceRequest("g", "GET", "/x", "n", "")).rejects.toBeInstanceOf(MissingDeviceKeyError);
    await expect(bindAccountKeyToGroup("g")).rejects.toBeInstanceOf(MissingDeviceKeyError);
    expect(await readAccountKid()).toBeNull();

    // A group whose copy is missing still signs with this device's key.
    await exportAccountPublicKeyJwk();
    expect((await signDeviceRequestWithKid("g", "GET", "/x", "n", "")).kid).toBe(await readAccountKid());
  });

  it("prepareGroupKeyForRegistration and syncGroupKeyToAccount backfill ACCOUNT_KEY_SLOT from legacy group key", async () => {
    expect(await syncGroupKeyToAccount("missing-group")).toBe(false);

    const legacyKp = await getOrCreateGroupKeyPair("legacy-group");
    expect(legacyKp.privateKey.extractable).toBe(false);
    expect(await hasAccountKey()).toBe(false);

    const synced = await syncGroupKeyToAccount("legacy-group");
    expect(synced).toBe(true);
    expect(await hasAccountKey()).toBe(true);

    const legacyJwk = await exportGroupPublicKeyJwk("legacy-group");
    const accountJwk = await exportAccountPublicKeyJwk();
    expect(accountJwk.x).toBe(legacyJwk.x);
    expect(accountJwk.y).toBe(legacyJwk.y);

    // Clear and test prepareGroupKeyForRegistration backfill when only group slot exists
    await clearAllDeviceKeys();
    expect(await hasAccountKey()).toBe(false);
    await getOrCreateGroupKeyPair("legacy-group-2");
    const preparedJwk = await prepareGroupKeyForRegistration("legacy-group-2");
    const accountAfterPrepare = await exportAccountPublicKeyJwk();
    expect(accountAfterPrepare.x).toBe(preparedJwk.x);
    expect(accountAfterPrepare.y).toBe(preparedJwk.y);
  });

  it("syncGroupKeyToAccount does not overwrite an existing account key", async () => {
    const accountJwkBefore = await exportAccountPublicKeyJwk();
    await getOrCreateGroupKeyPair("separate-group");

    const synced = await syncGroupKeyToAccount("separate-group");
    expect(synced).toBe(true);

    const accountJwkAfter = await exportAccountPublicKeyJwk();
    expect(accountJwkAfter.x).toBe(accountJwkBefore.x);
    expect(accountJwkAfter.y).toBe(accountJwkBefore.y);
  });

  it("signs group and account requests verifiable with crypto.subtle.verify against canonical format", async () => {
    const groupId = "grp-verify-1";
    const groupJwk = await prepareGroupKeyForRegistration(groupId);
    const verifyKey = await importEcdsaVerifyKey(groupJwk);

    const method = "post";
    const apiPath = `/groups/${groupId}/expenses`;
    const nonce = generateNonce();
    const timestamp = "1735000000000";
    const bodyString = JSON.stringify({ description: "Dinner", amount: 50 });

    const sigB64 = await signDeviceRequest(
      groupId,
      method,
      apiPath,
      nonce,
      bodyString,
      timestamp
    );
    const sigBytes = base64ToBytes(sigB64);
    expect(sigBytes.byteLength).toBe(64); // IEEE P1363 for P-256

    const bodyHash = await sha256Hex(bodyString);
    const canonical = `POST:${apiPath}:${timestamp}:${nonce}:${bodyHash}`;
    const enc = new TextEncoder();

    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      sigBytes,
      enc.encode(canonical)
    );
    expect(valid).toBe(true);

    const tampered = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      sigBytes,
      enc.encode(`POST:${apiPath}:${timestamp}:wrong-nonce:${bodyHash}`)
    );
    expect(tampered).toBe(false);

    // Account-scoped WS / GET signature with empty body
    const wsNonce = generateNonce();
    const wsTs = "1735000000123";
    const wsSigB64 = await signAccountRequest("WS", "/ws", wsNonce, "", wsTs);
    const emptyHash = await sha256Hex("");
    const wsCanonical = `WS:/ws:${wsTs}:${wsNonce}:${emptyHash}`;
    const wsValid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      base64ToBytes(wsSigB64),
      enc.encode(wsCanonical)
    );
    expect(wsValid).toBe(true);
  });

  it("getCurrentGroupKeyKid and getAccountKeyKid match SHA-256(x:y).slice(0, 16)", async () => {
    expect(await getAccountKeyKid()).toBeNull();
    expect(await getCurrentGroupKeyKid("grp-kid-1")).toBeNull();

    const jwk = await prepareGroupKeyForRegistration("grp-kid-1");
    const expectedKid = (await sha256Hex(`${jwk.x}:${jwk.y}`)).slice(0, 16);

    const groupKid = await getCurrentGroupKeyKid("grp-kid-1");
    const accountKid = await getAccountKeyKid();

    expect(groupKid).toMatch(/^[0-9a-f]{16}$/);
    expect(groupKid).toBe(expectedKid);
    expect(accountKid).toBe(groupKid);

    await clearAllDeviceKeys();
    expect(await getAccountKeyKid()).toBeNull();
    expect(await getCurrentGroupKeyKid("grp-kid-1")).toBeNull();
  });
});

describe("getOrCreateGroupKeyPair concurrency", () => {
  it("concurrent callers share one generated keypair", async () => {
    await clearAllDeviceKeys();
    const [a, b] = await Promise.all([
      getOrCreateGroupKeyPair("race-slot"),
      getOrCreateGroupKeyPair("race-slot"),
    ]);
    expect(a).toBe(b);
    const jwkA = await crypto.subtle.exportKey("jwk", a.publicKey);
    const jwkC = await crypto.subtle.exportKey("jwk", (await getOrCreateGroupKeyPair("race-slot")).publicKey);
    expect(jwkC).toEqual(jwkA);
  });
});
