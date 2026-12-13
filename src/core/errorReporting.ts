/**
 * Privacy-safe Sentry error reporting.
 *
 * Completely inert unless VITE_SENTRY_DSN was set at build time and this is a
 * production build. The SDK is loaded with a dynamic import after the page
 * has loaded and the browser is idle, so it never blocks startup and stays
 * out of the main chunk. Errors raised before it loads are buffered.
 *
 * Invite and sign-in links carry secrets in the query string, so every URL is
 * stripped to origin + path and every string is run through the logger's
 * redaction before leaving the device.
 */
import type { Breadcrumb, ErrorEvent } from "@sentry/browser";
import { redact, redactString } from "@/core/logger";

// Injected by vite `define`; absent under plain vitest.
declare const __SENTRY_RELEASE__: string | undefined;

type SentryClient = ReturnType<
  typeof import("@/core/sentryClient").startSentry
>;

const MAX_BUFFERED = 10;
const MAX_EVENTS_PER_PAGE = 25;

const IGNORE_ERRORS = [
  "ResizeObserver loop",
  "Failed to fetch",
  "NetworkError when attempting to fetch resource",
  "Load failed",
  "The operation was aborted",
  "AbortError",
  // Passkey prompt the user cancelled.
  "The operation either timed out or was not allowed",
  "Non-Error promise rejection captured",
];

const DENY_URLS = [
  /^chrome-extension:\/\//i,
  /^moz-extension:\/\//i,
  /^safari-extension:\/\//i,
  /^safari-web-extension:\/\//i,
];

let sentry: SentryClient | null = null;
let started = false;
let buffer: unknown[] = [];
let eventCount = 0;

function isEnabled(): boolean {
  return Boolean(import.meta.env.VITE_SENTRY_DSN) && import.meta.env.PROD;
}

function pushBuffered(error: unknown): void {
  if (buffer.length < MAX_BUFFERED) buffer.push(error);
}

/** Origin + path only; drops query and hash. Never throws. */
export function stripUrl(url: string): string {
  try {
    if (typeof url !== "string") return "";
    const u = new URL(url, "http://relative.invalid");
    const isRelative = u.origin === "http://relative.invalid";
    // Opaque origins (e.g. "null" for data:) fall back to protocol + path.
    const base = isRelative ? "" : u.origin === "null" ? u.protocol : u.origin;
    return `${base}${u.pathname}`;
  } catch {
    const cut = String(url).search(/[?#]/);
    return cut === -1 ? String(url) : String(url).slice(0, cut);
  }
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  if (
    crumb.category === "console" &&
    (crumb.level === "debug" || crumb.level === "log")
  ) {
    return null;
  }
  if (crumb.data) {
    const data = { ...crumb.data } as Record<string, unknown>;
    for (const key of ["url", "from", "to"]) {
      if (typeof data[key] === "string") data[key] = stripUrl(data[key]);
    }
    crumb.data = data;
  }
  if (typeof crumb.message === "string") {
    crumb.message = redactString(crumb.message);
  }
  return crumb;
}

export function scrubEvent(event: ErrorEvent): ErrorEvent | null {
  if (eventCount >= MAX_EVENTS_PER_PAGE) return null;
  eventCount += 1;

  if (event.request) {
    const req = event.request;
    if (typeof req.url === "string") req.url = stripUrl(req.url);
    delete req.query_string;
    delete req.cookies;
    delete req.data;
    if (req.headers) {
      const ua = Object.entries(req.headers).find(
        ([k]) => k.toLowerCase() === "user-agent"
      );
      req.headers = ua ? { "User-Agent": ua[1] } : {};
    }
  }

  if (typeof event.message === "string") {
    event.message = redactString(event.message);
  }
  for (const ex of event.exception?.values ?? []) {
    if (typeof ex.value === "string") ex.value = redactString(ex.value);
  }

  delete event.user;

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map((b) => scrubBreadcrumb(b))
      .filter((b): b is Breadcrumb => b !== null);
  }
  return event;
}

/** Test-only: resets the per-page-load event counter and module state. */
export function __resetErrorReportingForTests(): void {
  eventCount = 0;
  buffer = [];
  sentry = null;
  started = false;
}

export function reportError(
  error: unknown,
  context?: Record<string, unknown>
): void {
  if (sentry) {
    sentry.captureException(error, {
      extra: context ? (redact(context) as Record<string, unknown>) : undefined,
    });
    return;
  }
  if (isEnabled()) pushBuffered(error);
}

function whenIdle(run: () => void): void {
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => run());
    } else {
      window.setTimeout(run, 2000);
    }
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
}

function start(): void {
  if (started) return;
  started = true;

  const onError = (e: ErrorEvent | Event) => {
    const ev = e as globalThis.ErrorEvent;
    pushBuffered(ev.error ?? ev.message ?? "Unknown error");
  };
  const onRejection = (e: PromiseRejectionEvent) => pushBuffered(e.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  const removeListeners = () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };

  whenIdle(() => {
    import("@/core/sentryClient")
      .then(({ startSentry }) => {
        const client = startSentry({
          dsn: import.meta.env.VITE_SENTRY_DSN,
          environment:
            import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE,
          release:
            typeof __SENTRY_RELEASE__ === "string"
              ? __SENTRY_RELEASE__
              : undefined,
          // v11 replaced sendDefaultPii with dataCollection.
          dataCollection: {
            userInfo: false,
            cookies: false,
            httpBodies: [],
            urlQueryParams: false,
          },
          maxBreadcrumbs: 30,
          ignoreErrors: IGNORE_ERRORS,
          denyUrls: DENY_URLS,
          beforeSend: scrubEvent,
          beforeBreadcrumb: scrubBreadcrumb,
        });
        const pending = buffer;
        buffer = [];
        removeListeners();
        sentry = client;
        for (const err of pending) client.captureException(err);
      })
      .catch(() => {
        buffer = [];
        removeListeners();
      });
  });
}

export function initErrorReporting(): void {
  // Inline env checks (not isEnabled()) so the bundler folds this away when no
  // DSN is set and the SDK chunk is not emitted at all.
  if (import.meta.env.VITE_SENTRY_DSN && import.meta.env.PROD) start();
}
