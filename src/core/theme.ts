import { useSyncExternalStore } from "react";

/**
 * Per-device colour theme. Stored outside the account store on purpose: it is
 * a property of this browser, survives sign-out, and must be readable by
 * public/theme-init.js before React loads (keep the key and colours in sync).
 */
export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "splitr_theme";
const THEME_COLOR: Record<ResolvedTheme, string> = {
  light: "#F6F5F0",
  dark: "#11100d",
};

const listeners = new Set<() => void>();
let systemQuery: MediaQueryList | null = null;

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage blocked: follow the system setting.
  }
  return "system";
}

let preference: ThemePreference =
  typeof window === "undefined" ? "system" : readPreference();

function systemPrefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export function resolveTheme(pref: ThemePreference = preference): ResolvedTheme {
  if (pref === "system") return systemPrefersDark() ? "dark" : "light";
  return pref;
}

function applyTheme(): void {
  if (typeof document === "undefined") return;
  const resolved = resolveTheme();
  document.documentElement.setAttribute("data-theme", resolved);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLOR[resolved]);
}

function emit(): void {
  for (const l of listeners) l();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Applies the theme now and follows the OS setting while on "system". */
export function initTheme(): void {
  if (typeof window === "undefined") return;
  applyTheme();
  if (systemQuery || typeof window.matchMedia !== "function") return;
  systemQuery = window.matchMedia("(prefers-color-scheme: dark)");
  systemQuery.addEventListener?.("change", () => {
    if (preference !== "system") return;
    applyTheme();
    emit();
  });
}

export function getThemePreference(): ThemePreference {
  return preference;
}

export function setThemePreference(next: ThemePreference): void {
  if (next === preference) return;
  preference = next;
  try {
    if (next === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Not persisted; still applies for this session.
  }
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => unknown;
  };
  // Soft cross-fade between palettes where supported.
  if (typeof doc.startViewTransition === "function" && !prefersReducedMotion()) {
    doc.startViewTransition(applyTheme);
  } else {
    applyTheme();
  }
  emit();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, getThemePreference, () => "system");
}

export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(
    subscribe,
    () => resolveTheme(),
    () => "light"
  );
}
