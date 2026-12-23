import { DEVICE_LIMIT_REACHED_CODE } from "@/contract";
import { ApiError } from "@/core/apiClient";

export interface RemovableDevice {
  kid: string;
  label: string;
  lastUsedAt: string | null;
}

/** Sent with every sign-in: this app can show the list, and which device to remove once chosen. */
export interface DeviceChoice {
  canChooseDevice?: boolean;
  removeKid?: string;
}

/** The devices to choose from when the server says the account is full; null for any other error. */
export function devicesToChooseFrom(err: unknown): RemovableDevice[] | null {
  if (!(err instanceof ApiError) || err.data.code !== DEVICE_LIMIT_REACHED_CODE) return null;
  return Array.isArray(err.data.devices) && err.data.devices.length > 0
    ? (err.data.devices as RemovableDevice[])
    : null;
}

/** An AbortError, so the passkey screens treat it like a dismissed system prompt. */
export const deviceChoiceCancelled = () =>
  Object.assign(new Error("Sign-in cancelled. No device was removed."), { name: "AbortError" });

export const isDeviceChoiceCancelled = (err: unknown): boolean =>
  err instanceof Error && err.name === "AbortError";
