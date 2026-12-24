import { STORAGE_KEYS } from "@/lib/storageConstants";

// A fingerprint, not the address: this is used on shared computers.
async function fingerprint(email: string): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** This browser removed the account's last device, so there is nothing to approve from. */
export async function rememberNoDeviceLeft(email: string): Promise<void> {
  try {
    localStorage.setItem(STORAGE_KEYS.NO_DEVICE_HINT, await fingerprint(email));
  } catch {
    // Only a shortcut: sign-in still works without it.
  }
}

export async function hasNoDeviceLeft(email: string): Promise<boolean> {
  try {
    return localStorage.getItem(STORAGE_KEYS.NO_DEVICE_HINT) === (await fingerprint(email));
  } catch {
    return false;
  }
}
