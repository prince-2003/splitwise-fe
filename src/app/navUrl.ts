import type { NavSection } from "@/core/types";
import { useAppStore } from "@/core/store";

/**
 * The page the user is on is mirrored into the URL (`?group=<id>` or
 * `?view=<section>`) so a reload (pull-to-refresh, "Update now", F5) reopens
 * the same page instead of dropping back to the dashboard.
 */
const URL_VIEWS: ReadonlySet<NavSection> = new Set<NavSection>([
  "activity",
  "friends",
  "devices",
  "account",
]);

/** Params that mark an invite / sign-in link rather than a plain page URL. */
const LINK_PARAMS = ["secret", "claim", "link", "accountLink"] as const;

const GROUP_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function buildNavUrl(nav: NavSection, groupId: string | null): string {
  const base = window.location.pathname;
  if (nav === "group" && groupId) {
    return `${base}?group=${encodeURIComponent(groupId)}`;
  }
  if (URL_VIEWS.has(nav)) return `${base}?view=${nav}`;
  return base;
}

export function readNavFromUrl(
  search: string = window.location.search
): { nav: NavSection; groupId: string | null } | null {
  const params = new URLSearchParams(search);
  if (LINK_PARAMS.some((p) => params.has(p))) return null;
  const groupId = params.get("group");
  if (groupId) {
    return GROUP_ID_RE.test(groupId) ? { nav: "group", groupId } : null;
  }
  const view = params.get("view") as NavSection | null;
  if (view && URL_VIEWS.has(view)) return { nav: view, groupId: null };
  return null;
}

/**
 * Reopens the page from the URL after a reload. Runs once before the first
 * render (the persisted store hydrates synchronously), and only for a
 * signed-in user: guests opening `?group=` still go through the invite flow.
 */
export function restoreNavFromUrl(): void {
  if (typeof window === "undefined") return;
  const target = readNavFromUrl();
  if (!target) return;
  const st = useAppStore.getState();
  if (!st.currentUser?.id) return;
  st.setActiveNav(target.nav, target.groupId);
}

/**
 * True when `?group=` in the boot URL is just the page restored by
 * restoreNavFromUrl (not an invite link), so the invite flow must be skipped.
 */
export function isRestoredGroupUrl(groupId: string | null): boolean {
  if (!groupId) return false;
  const target = readNavFromUrl();
  const st = useAppStore.getState();
  return (
    !!target &&
    target.groupId === groupId &&
    !!st.currentUser?.id &&
    st.activeNav === "group" &&
    st.activeGroupId === groupId
  );
}
