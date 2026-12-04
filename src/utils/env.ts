const rawApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || "";
const rawWsUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim() || "";

/** Base HTTP API URL loaded strictly from `VITE_API_URL`. */
export const API_BASE_URL = rawApiUrl.replace(/\/+$/, "");

/**
 * WebSocket endpoint URL loaded from `VITE_WS_URL`, or derived from `VITE_API_URL`
 * (supporting both absolute `http(s)://` URLs and same-origin relative prefixes such as `/api`).
 */
export function getWsUrl(): string {
  if (rawWsUrl) {
    return rawWsUrl.replace(/\/+$/, "");
  }
  if (/^https?:\/\//i.test(API_BASE_URL)) {
    return `${API_BASE_URL.replace(/^http/i, "ws")}/ws`;
  }
  if (typeof window !== "undefined") {
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const prefix = API_BASE_URL
      ? API_BASE_URL.startsWith("/")
        ? API_BASE_URL
        : `/${API_BASE_URL}`
      : "";
    return `${wsProto}//${window.location.host}${prefix}/ws`;
  }
  return "";
}
