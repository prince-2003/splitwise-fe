/**
 * Centralised, validated access to build-time environment configuration.
 *
 * - `VITE_API_URL`: absolute origin (+ optional path) of the API, e.g.
 *   `https://api.splitr.app` or `https://splitr.app/api`, OR a same-origin
 *   path prefix such as `/api` (proxied by the host). Defaults to
 *   `http://localhost:3000` for local development.
 * - `VITE_WS_URL` (optional): full WebSocket endpoint, e.g.
 *   `wss://api.splitr.app/ws` or a same-origin path like `/api/ws`. When
 *   absent it is derived from the API URL (`http→ws`, `https→wss`, + `/ws`).
 *
 * The same derivation is mirrored at build time by the CSP plugin in
 * vite.config.ts so `connect-src` allows exactly these origins.
 */

// Injected by vite `define` from package.json; absent under plain vitest.
declare const __APP_VERSION__: string | undefined;

export const DEFAULT_API_URL = "http://localhost:3000";

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

/** Normalises a raw VITE_API_URL into a fetch base (no trailing slash). */
export function resolveApiBaseUrl(raw: string | undefined | null): string {
  const value = (raw ?? "").trim();
  if (!value) return DEFAULT_API_URL;
  if (value.startsWith("/") && !value.startsWith("//")) {
    // Same-origin prefix: "/api/" -> "/api", "/" -> "" (root-relative)
    return stripTrailingSlashes(value);
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return DEFAULT_API_URL;
    }
    return stripTrailingSlashes(`${url.origin}${url.pathname}`);
  } catch {
    return DEFAULT_API_URL;
  }
}

function currentLocation(): { protocol: string; host: string } | null {
  if (typeof window === "undefined" || !window.location?.host) return null;
  return { protocol: window.location.protocol, host: window.location.host };
}

function sameOriginWs(path: string): string {
  const loc = currentLocation();
  if (!loc) return path;
  const scheme = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${loc.host}${path}`;
}

/**
 * Resolves the WebSocket endpoint from an explicit VITE_WS_URL or, failing
 * that, from the resolved API base (`<api>/ws`).
 */
export function resolveWsUrl(
  rawWs: string | undefined | null,
  apiBase: string
): string {
  const ws = (rawWs ?? "").trim();
  if (ws) {
    if (ws.startsWith("/") && !ws.startsWith("//")) {
      return sameOriginWs(stripTrailingSlashes(ws) || "/");
    }
    try {
      const url = new URL(ws);
      if (url.protocol === "http:") url.protocol = "ws:";
      else if (url.protocol === "https:") url.protocol = "wss:";
      if (url.protocol === "ws:" || url.protocol === "wss:") {
        return stripTrailingSlashes(url.toString());
      }
    } catch {
      // Fall through to derivation from the API base
    }
  }
  if (apiBase.startsWith("/") || apiBase === "") {
    return sameOriginWs(`${apiBase}/ws`);
  }
  return `${apiBase.replace(/^http/i, "ws")}/ws`;
}

const rawEnv = import.meta.env as Record<string, string | undefined>;

/** Fetch base for all REST calls (absolute or same-origin prefix). */
export const API_BASE_URL = resolveApiBaseUrl(rawEnv.VITE_API_URL);

/** Lazily resolved so same-origin derivation sees the live `location`. */
export function getWsUrl(): string {
  return resolveWsUrl(rawEnv.VITE_WS_URL, API_BASE_URL);
}

/** App version from package.json (injected at build time). */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === "string" && __APP_VERSION__
    ? __APP_VERSION__
    : "dev";

/** Shown as the last way to get back in. Empty until one is set. */
export const SUPPORT_EMAIL = (rawEnv.VITE_SUPPORT_EMAIL ?? "").trim();

/** Whether to send x-request-id / x-trace-id (requires backend CORS allowlist). */
export const SEND_CORRELATION_HEADERS =
  (rawEnv.VITE_CORRELATION_HEADERS ?? "").trim().toLowerCase() !== "off";
