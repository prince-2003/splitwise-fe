/**
 * Minimal leveled logger with a redacted in-memory ring buffer so users can
 * export diagnostics (e.g. from the ErrorBoundary) without leaking secrets.
 *
 * Level precedence: localStorage `splitr-log-level` > VITE_LOG_LEVEL >
 * default (`debug` in dev, `warn` in production).
 */
import { APP_VERSION } from "@/core/env";

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

export interface LogEntry {
  ts: string;
  level: Exclude<LogLevel, "silent">;
  message: string;
  context?: unknown;
}

export const LOG_LEVEL_STORAGE_KEY = "splitr-log-level";
export const LOG_BUFFER_SIZE = 200;

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === "string" && value in LEVEL_RANK;
}

/** Resolves the active console threshold (re-read each call; cheap). */
export function getLogLevel(): LogLevel {
  try {
    const stored =
      typeof localStorage !== "undefined"
        ? localStorage.getItem(LOG_LEVEL_STORAGE_KEY)?.trim().toLowerCase()
        : undefined;
    if (isLogLevel(stored)) return stored;
  } catch {
    // Storage blocked
  }
  const envLevel = (
    import.meta.env.VITE_LOG_LEVEL as string | undefined
  )?.trim().toLowerCase();
  if (isLogLevel(envLevel)) return envLevel;
  return import.meta.env.DEV ? "debug" : "warn";
}

// ---------------------------------------------------------------------------
// Redaction
// ---------------------------------------------------------------------------

const REDACTED = "[REDACTED]";

/** Keys whose values must never reach the buffer or console. */
const SENSITIVE_KEY_RE =
  /signature|nonce|token|secret|password|passphrase|authorization|cookie|jwk|privatekey|publickey|credential|code|otp|email|x-group-secret|x-signature|x-nonce/i;

/** Keys that look sensitive by substring but are safe diagnostic metadata. */
const SAFE_KEYS = new Set(["status", "statusCode", "errorCode", "code_type"]);

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
// Long opaque base64/base64url/hex runs (secrets, signatures, keys). UUIDs (36
// chars) and Mongo ObjectIds (24 chars) stay readable for correlation.
const OPAQUE_RE = /[A-Za-z0-9+/_=-]{40,}/g;
const INLINE_KV_RE =
  /\b(signature|nonce|token|secret|code|otp|password|jwk|x-group-secret|x-signature|x-nonce)(["']?\s*[:=]\s*["']?)([^\s"',;&}]+)/gi;

export function redactString(value: string): string {
  return value
    .replace(JWT_RE, REDACTED)
    .replace(EMAIL_RE, "[EMAIL]")
    .replace(INLINE_KV_RE, (_m, key: string, sep: string) => `${key}${sep}${REDACTED}`)
    .replace(OPAQUE_RE, REDACTED);
}

function isSensitiveKey(key: string): boolean {
  return !SAFE_KEYS.has(key) && SENSITIVE_KEY_RE.test(key);
}

/** Deep-copies `value` with sensitive keys and secret-looking strings redacted. */
export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") return undefined;
  if (depth > 6) return "[Truncated]";

  if (value instanceof Error) {
    const out: Record<string, unknown> = {
      name: value.name,
      message: redactString(value.message),
    };
    if (value.stack) out.stack = redactString(value.stack);
    for (const key of ["status", "requestId", "traceId"] as const) {
      const v = (value as unknown as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = redact(v, depth + 1, seen);
    }
    return out;
  }

  if (typeof value === "object") {
    if (seen.has(value)) return "[Circular]";
    seen.add(value);
    if (Array.isArray(value)) {
      return value.slice(0, 50).map((v) => redact(v, depth + 1, seen));
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isSensitiveKey(k) ? REDACTED : redact(v, depth + 1, seen);
    }
    return out;
  }
  return String(value);
}

// ---------------------------------------------------------------------------
// Ring buffer + logger
// ---------------------------------------------------------------------------

const buffer: LogEntry[] = [];

function record(level: LogEntry["level"], message: string, context?: unknown): void {
  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    message: redactString(String(message)),
  };
  if (context !== undefined) entry.context = redact(context);
  buffer.push(entry);
  if (buffer.length > LOG_BUFFER_SIZE) {
    buffer.splice(0, buffer.length - LOG_BUFFER_SIZE);
  }

  const threshold = getLogLevel();
  if (LEVEL_RANK[level] < LEVEL_RANK[threshold]) return;
  const sink =
    level === "error"
      ? console.error
      : level === "warn"
        ? console.warn
        : level === "info"
          ? console.info
          : console.debug;
  if (entry.context !== undefined) {
    sink(`[splitr] ${entry.message}`, entry.context);
  } else {
    sink(`[splitr] ${entry.message}`);
  }
}

export const logger = {
  debug: (message: string, context?: unknown) => {
    // Debug entries are only buffered when debug logging is enabled.
    if (LEVEL_RANK[getLogLevel()] <= LEVEL_RANK.debug) record("debug", message, context);
  },
  info: (message: string, context?: unknown) => record("info", message, context),
  warn: (message: string, context?: unknown) => record("warn", message, context),
  error: (message: string, context?: unknown) => record("error", message, context),
};

/** Snapshot (oldest first) of the redacted ring buffer. */
export function getRecentLogs(): LogEntry[] {
  return buffer.map((e) => ({ ...e }));
}

/** Test helper: empties the ring buffer. */
export function clearRecentLogs(): void {
  buffer.length = 0;
}

/** Human-shareable diagnostic bundle (already redacted). */
export function exportDiagnosticLogs(): string {
  const env: Record<string, unknown> = {
    app: "splitr",
    version: APP_VERSION,
    mode: import.meta.env.MODE,
    exportedAt: new Date().toISOString(),
  };
  if (typeof navigator !== "undefined") {
    env.userAgent = navigator.userAgent;
    env.online = navigator.onLine;
  }
  if (typeof window !== "undefined" && window.location) {
    // Path only: query strings / hashes can carry invite secrets.
    env.path = window.location.pathname;
  }
  const lines = [
    "# Splitr diagnostics",
    JSON.stringify(env),
    ...buffer.map((e) => JSON.stringify(e)),
  ];
  return lines.join("\n");
}
