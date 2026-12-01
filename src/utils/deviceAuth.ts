const DB_NAME = "splitr-device-auth";
const STORE_NAME = "keypairs";
const DB_VERSION = 1;

function openAuthDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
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

/**
 * Retrieves or generates a non-extractable ECDSA P-256 keypair for a group,
 * persisted securely in IndexedDB.
 */
export async function getOrCreateGroupKeyPair(
  groupId: string
): Promise<CryptoKeyPair> {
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

/** Exports the public key as JWK to send to the backend during /claim. */
export async function exportGroupPublicKeyJwk(
  groupId: string
): Promise<JsonWebKey> {
  const kp = await getOrCreateGroupKeyPair(groupId);
  return crypto.subtle.exportKey("jwk", kp.publicKey);
}

const ACCOUNT_KEY_SLOT = "__account__";

/** Exports a device-level account public key JWK for approval or account-link flows. */
export async function exportAccountPublicKeyJwk(): Promise<JsonWebKey> {
  return exportGroupPublicKeyJwk(ACCOUNT_KEY_SLOT);
}

/** Copies the device-level account keypair into a specific group slot after approval. */
export async function bindAccountKeyToGroup(groupId: string): Promise<void> {
  const kp = await getOrCreateGroupKeyPair(ACCOUNT_KEY_SLOT);
  await idbPut(groupId, kp);
}

/**
 * Signs an API request with the device's private ECDSA P-256 key.
 * Canonical format: `${METHOD}:${apiPath}:${nonce}:${sha256Hex(bodyString)}`
 */
export async function signDeviceRequest(
  groupId: string,
  method: string,
  apiPath: string,
  nonce: string,
  bodyString: string
): Promise<string> {
  const kp = await getOrCreateGroupKeyPair(groupId);
  const enc = new TextEncoder();
  const bodyDigest = await crypto.subtle.digest("SHA-256", enc.encode(bodyString));
  const bodyHash = toHex(bodyDigest);
  const canonical = `${method.toUpperCase()}:${apiPath}:${nonce}:${bodyHash}`;

  const sigBuf = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    kp.privateKey,
    enc.encode(canonical)
  );

  return toBase64(sigBuf);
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
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${jwk.x}:${jwk.y}`)
    );
    return toHex(digest).slice(0, 16);
  } catch {
    return null;
  }
}
