import { STORAGE_KEYS } from "@/lib/storageConstants";
import { buildCanonicalRequest } from "@/contract";

const DB_NAME = STORAGE_KEYS.AUTH_IDB_NAME;
const STORE_NAME = STORAGE_KEYS.AUTH_IDB_STORE;
const DB_VERSION = STORAGE_KEYS.AUTH_IDB_VERSION;

export const ACCOUNT_KEY_SLOT = STORAGE_KEYS.ACCOUNT_KEY_SLOT;

let dbPromise: Promise<IDBDatabase> | null = null;

function openAuthDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Let deleteDatabase / upgrades proceed; the next call reopens.
      db.onversionchange = () => {
        db.close();
        if (dbPromise === p) dbPromise = null;
      };
      db.onclose = () => {
        if (dbPromise === p) dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  dbPromise = p;
  p.catch(() => {
    if (dbPromise === p) dbPromise = null;
  });
  return p;
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openAuthDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openAuthDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const req = tx.objectStore(STORE_NAME).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllDeviceKeys(): Promise<void> {
  try {
    const db = await openAuthDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const req = tx.objectStore(STORE_NAME).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IndexedDB unavailability
  }
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/** Computes lowercase hex SHA-256 digest of a UTF-8 string. */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input)
  );
  return toHex(digest);
}

/**
 * Retrieves or generates a non-extractable ECDSA P-256 keypair for a slot,
 * persisted securely in IndexedDB.
 */
export function getOrCreateGroupKeyPair(
  groupId: string
): Promise<CryptoKeyPair> {
  // Concurrent callers share one creation so they cannot generate different keys.
  let p = inFlightKeyPairs.get(groupId);
  if (!p) {
    p = loadOrCreateKeyPair(groupId).finally(() => inFlightKeyPairs.delete(groupId));
    inFlightKeyPairs.set(groupId, p);
  }
  return p;
}

/** IndexedDB answered and this browser has no key: only signing in can make a new one. */
export class MissingDeviceKeyError extends Error {
  constructor() {
    super("This browser needs to confirm it's you. Sign in again.");
    this.name = "MissingDeviceKeyError";
  }
}

const inFlightKeyPairs = new Map<string, Promise<CryptoKeyPair>>();

async function loadOrCreateKeyPair(groupId: string): Promise<CryptoKeyPair> {
  const existing = await idbGet<CryptoKeyPair>(groupId);
  if (existing?.privateKey && existing?.publicKey) {
    return existing;
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false, // non-extractable private key
    ["sign", "verify"]
  );

  await idbPut(groupId, keyPair);
  return keyPair;
}

/** The existing key of a slot. Never creates one: a new key would only get refused by the server. */
async function loadKeyPair(slot: string): Promise<CryptoKeyPair> {
  const kp =
    (await idbGet<CryptoKeyPair>(slot)) ??
    // Every group copy is this device's one key.
    (await idbGet<CryptoKeyPair>(ACCOUNT_KEY_SLOT));
  if (!kp?.privateKey || !kp.publicKey) throw new MissingDeviceKeyError();
  return kp;
}

/** Key id of this browser's key, or null when it has none. Rejects when storage cannot be read. */
export async function readAccountKid(): Promise<string | null> {
  const kp = await idbGet<CryptoKeyPair>(ACCOUNT_KEY_SLOT);
  if (!kp?.privateKey || !kp.publicKey) return null;
  return computeKidFromJwk(await crypto.subtle.exportKey("jwk", kp.publicKey));
}

/** Returns true if a non-extractable keypair exists in the account key slot. */
export async function hasAccountKey(): Promise<boolean> {
  try {
    const existing = await idbGet<CryptoKeyPair>(ACCOUNT_KEY_SLOT);
    return !!(existing?.privateKey && existing?.publicKey);
  } catch {
    return false;
  }
}

/** Exports the public key as JWK for a specific group slot. */
export async function exportGroupPublicKeyJwk(
  groupId: string
): Promise<JsonWebKey> {
  const kp = await getOrCreateGroupKeyPair(groupId);
  return crypto.subtle.exportKey("jwk", kp.publicKey);
}

/** Exports the device-level account public key JWK for signup, approval, or account-link flows. */
export async function exportAccountPublicKeyJwk(): Promise<JsonWebKey> {
  return exportGroupPublicKeyJwk(ACCOUNT_KEY_SLOT);
}

/** Copies the device-level account keypair into a specific group slot. */
export async function bindAccountKeyToGroup(groupId: string): Promise<void> {
  await idbPut(groupId, await loadKeyPair(ACCOUNT_KEY_SLOT));
}

/**
 * Ensures `ACCOUNT_KEY_SLOT` and `groupId` share the same ECDSA keypair prior to
 * `claimMemberToken`, `completeDeviceLink`, or `POST /groups/:groupId/join`,
 * returning the public JWK to register on the server.
 */
export async function prepareGroupKeyForRegistration(
  groupId: string
): Promise<JsonWebKey> {
  const accountKp = await idbGet<CryptoKeyPair>(ACCOUNT_KEY_SLOT);
  if (accountKp?.privateKey && accountKp?.publicKey) {
    await idbPut(groupId, accountKp);
    return crypto.subtle.exportKey("jwk", accountKp.publicKey);
  }

  const groupKp = await idbGet<CryptoKeyPair>(groupId);
  if (groupKp?.privateKey && groupKp?.publicKey) {
    await idbPut(ACCOUNT_KEY_SLOT, groupKp);
    return crypto.subtle.exportKey("jwk", groupKp.publicKey);
  }

  const freshKp = await getOrCreateGroupKeyPair(ACCOUNT_KEY_SLOT);
  await idbPut(groupId, freshKp);
  return crypto.subtle.exportKey("jwk", freshKp.publicKey);
}

/** Backfills `ACCOUNT_KEY_SLOT` from an existing group slot if the account slot is empty. */
export async function syncGroupKeyToAccount(groupId: string): Promise<boolean> {
  try {
    const accountKp = await idbGet<CryptoKeyPair>(ACCOUNT_KEY_SLOT);
    if (accountKp?.privateKey && accountKp?.publicKey) return true;
    const groupKp = await idbGet<CryptoKeyPair>(groupId);
    if (groupKp?.privateKey && groupKp?.publicKey) {
      await idbPut(ACCOUNT_KEY_SLOT, groupKp);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Canonical key id of a public JWK: first 16 hex chars of sha256(`${x}:${y}`).
 * Must stay identical to the backend's `computeKid` (src/utils/crypto.ts); see the shared
 * test vector in deviceAuth.test.ts. Sent as `x-key-id` / WS `kid` purely as a lookup hint
 * (never part of the signed canonical string).
 */
export async function computeKidFromJwk(jwk: JsonWebKey): Promise<string> {
  return (await sha256Hex(`${jwk.x}:${jwk.y}`)).slice(0, 16);
}

export interface SignedWithKid {
  signature: string;
  kid: string;
}

async function signWithSlotAndKid(
  slot: string,
  method: string,
  apiPath: string,
  nonce: string,
  bodyString: string,
  timestamp: string = String(Date.now())
): Promise<SignedWithKid> {
  const kp = await loadKeyPair(slot);
  const bodyHash = await sha256Hex(bodyString);
  const canonical = buildCanonicalRequest({ method, apiPath, timestamp, nonce, bodyHash });

  const sigBuf = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    kp.privateKey,
    new TextEncoder().encode(canonical)
  );

  const kid = await computeKidFromJwk(await crypto.subtle.exportKey("jwk", kp.publicKey));
  return { signature: toBase64(sigBuf), kid };
}

async function signWithSlot(
  slot: string,
  method: string,
  apiPath: string,
  nonce: string,
  bodyString: string,
  timestamp: string = String(Date.now())
): Promise<string> {
  return (await signWithSlotAndKid(slot, method, apiPath, nonce, bodyString, timestamp)).signature;
}

/** Like `signDeviceRequest` but also returns the signing key's kid (for `x-key-id` / WS `kid`). */
export function signDeviceRequestWithKid(
  groupId: string,
  method: string,
  apiPath: string,
  nonce: string,
  bodyString: string,
  timestamp: string = String(Date.now())
): Promise<SignedWithKid> {
  return signWithSlotAndKid(groupId, method, apiPath, nonce, bodyString, timestamp);
}

/** Like `signAccountRequest` but also returns the signing key's kid (for `x-key-id` / WS `kid`). */
export function signAccountRequestWithKid(
  method: string,
  apiPath: string,
  nonce: string,
  bodyString: string,
  timestamp: string = String(Date.now())
): Promise<SignedWithKid> {
  return signWithSlotAndKid(ACCOUNT_KEY_SLOT, method, apiPath, nonce, bodyString, timestamp);
}

/**
 * Signs a group-scoped API request with the device's private ECDSA P-256 key.
 * Canonical format: `${METHOD}:${apiPath}:${timestamp}:${nonce}:${sha256Hex(bodyString)}`
 */
export async function signDeviceRequest(
  groupId: string,
  method: string,
  apiPath: string,
  nonce: string,
  bodyString: string,
  timestamp: string = String(Date.now())
): Promise<string> {
  return signWithSlot(groupId, method, apiPath, nonce, bodyString, timestamp);
}

/**
 * Signs an account-scoped API or WebSocket request using `ACCOUNT_KEY_SLOT`.
 * Canonical format: `${METHOD}:${apiPath}:${timestamp}:${nonce}:${sha256Hex(bodyString)}`
 */
export async function signAccountRequest(
  method: string,
  apiPath: string,
  nonce: string,
  bodyString: string,
  timestamp: string = String(Date.now())
): Promise<string> {
  return signWithSlot(ACCOUNT_KEY_SLOT, method, apiPath, nonce, bodyString, timestamp);
}

export function generateNonce(): string {
  return crypto.randomUUID();
}

export function getDeviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/i.test(ua)
    ? "iOS"
    : /Android/i.test(ua)
      ? "Android"
      : /Mac/i.test(ua)
        ? "macOS"
        : /Windows/i.test(ua)
          ? "Windows"
          : "Linux";
  const browser = /Edg/i.test(ua)
    ? "Edge"
    : /Chrome/i.test(ua)
      ? "Chrome"
      : /Safari/i.test(ua)
        ? "Safari"
        : /Firefox/i.test(ua)
          ? "Firefox"
          : "Browser";
  return `${browser} · ${os}`;
}

export async function getCurrentGroupKeyKid(
  groupId: string
): Promise<string | null> {
  try {
    const existing = await idbGet<CryptoKeyPair>(groupId);
    if (!existing?.publicKey) return null;
    const jwk = await crypto.subtle.exportKey("jwk", existing.publicKey);
    return await computeKidFromJwk(jwk);
  } catch {
    return null;
  }
}

export async function getAccountKeyKid(): Promise<string | null> {
  return getCurrentGroupKeyKid(ACCOUNT_KEY_SLOT);
}

// ---------------------------------------------------------------------------
// Remembered accounts: keys are strictly per account.
//
// The active account's keypair lives in ACCOUNT_KEY_SLOT (and is copied into
// each of its group slots). When the user switches accounts without removing
// this device, the key is *stashed* under `acct:<personId>` and the active slot
// is emptied, so the next identity can only ever get a fresh key and can never
// sign with another account's key. Switching back restores the stashed key.
// ---------------------------------------------------------------------------

const STASH_PREFIX = "acct:";

async function idbDelete(key: string): Promise<void> {
  const db = await openAuthDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const req = tx.objectStore(STORE_NAME).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/** Moves the active account key into the per-account stash and empties the active slot. */
export async function stashAccountKey(personId: string): Promise<boolean> {
  try {
    const kp = await idbGet<CryptoKeyPair>(ACCOUNT_KEY_SLOT);
    if (!kp?.privateKey || !kp?.publicKey) return false;
    await idbPut(`${STASH_PREFIX}${personId}`, kp);
    await idbDelete(ACCOUNT_KEY_SLOT);
    return true;
  } catch {
    return false;
  }
}

/** Restores a stashed account key into the active slot (it stays stashed too). */
export async function restoreAccountKey(personId: string): Promise<boolean> {
  try {
    const kp = await idbGet<CryptoKeyPair>(`${STASH_PREFIX}${personId}`);
    if (!kp?.privateKey || !kp?.publicKey) return false;
    await idbPut(ACCOUNT_KEY_SLOT, kp);
    return true;
  } catch {
    return false;
  }
}

export async function hasStashedAccountKey(personId: string): Promise<boolean> {
  try {
    const kp = await idbGet<CryptoKeyPair>(`${STASH_PREFIX}${personId}`);
    return !!(kp?.privateKey && kp?.publicKey);
  } catch {
    return false;
  }
}

/** Deletes one account's stashed key. */
export async function forgetAccountKey(personId: string): Promise<void> {
  try {
    await idbDelete(`${STASH_PREFIX}${personId}`);
  } catch {
    // Ignore IndexedDB unavailability
  }
}

/**
 * Deletes the ACTIVE account's keys (active slot + the given group slots) and
 * nothing else: other remembered accounts' stashed keys are untouched.
 */
export async function clearActiveAccountKeys(groupIds: string[]): Promise<void> {
  for (const id of [ACCOUNT_KEY_SLOT, ...groupIds]) {
    try {
      await idbDelete(id);
    } catch {
      // Ignore IndexedDB unavailability
    }
  }
}
