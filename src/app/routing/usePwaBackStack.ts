import { useEffect, useRef } from "react";
import type { NavSection } from "@/domain/types";
import { buildNavUrl } from "@/app/routing/navUrl";

export interface UsePwaBackStackOptions {
  activeNav: NavSection;
  activeGroupId: string | null;
  anyOverlayOpen: boolean;
  /** Returns false if an open form blocked the close (e.g. unsaved input). */
  onCloseAllOverlays: () => void | boolean;
  onRestoreNav: (nav: NavSection, groupId: string | null) => void;
}

const VALID_NAV_SECTIONS: ReadonlySet<string> = new Set<NavSection>([
  "dashboard",
  "activity",
  "friends",
  "group",
  "devices",
  "account",
]);

interface PageEntry {
  splitrNav: NavSection;
  splitrGroupId: string | null;
  /** Entries above the dashboard, so Back goes up a level instead of replaying every visit. */
  splitrDepth: number;
}

function depthFor(nav: NavSection, fromNav: NavSection, fromDepth: number): number {
  if (nav === "dashboard") return 0;
  if (nav !== "group") return 1;
  return fromNav === "group" ? fromDepth : fromDepth + 1;
}

export function usePwaBackStack({
  activeNav,
  activeGroupId,
  anyOverlayOpen,
  onCloseAllOverlays,
  onRestoreNav,
}: UsePwaBackStackOptions): void {
  const lastNavRef = useRef<{ nav: NavSection; groupId: string | null }>({
    nav: activeNav,
    groupId: activeGroupId,
  });
  const isPoppingRef = useRef(false);
  const skipNextPopRef = useRef(false);
  const historyReadyRef = useRef(false);
  const pageDepthRef = useRef(0);
  /** A page waiting for `history.go` to reach the level it is written to. */
  const pendingRef = useRef<PageEntry | null>(null);

  const anyOverlayOpenRef = useRef(anyOverlayOpen);
  anyOverlayOpenRef.current = anyOverlayOpen;
  const prevOverlayOpenRef = useRef(false);

  const onCloseAllOverlaysRef = useRef(onCloseAllOverlays);
  onCloseAllOverlaysRef.current = onCloseAllOverlays;
  const onRestoreNavRef = useRef(onRestoreNav);
  onRestoreNavRef.current = onRestoreNav;

  /** Puts `page` at its level of history: push when deeper, replace when level, else climb first. */
  const writePageRef = useRef((page: PageEntry) => {
    const url = buildNavUrl(page.splitrNav, page.splitrGroupId);
    const current: number = window.history.state?.splitrDepth ?? 0;
    if (page.splitrDepth < current) {
      pendingRef.current = page;
      window.history.go(page.splitrDepth - current);
      return;
    }
    if (page.splitrDepth > current) window.history.pushState(page, "", url);
    else window.history.replaceState(page, "", url);
    // A sheet that is still open keeps its own entry on top of the page.
    if (anyOverlayOpenRef.current) {
      window.history.pushState(
        { ...page, splitrModal: true, splitrDepth: page.splitrDepth + 1 },
        "",
        url
      );
    }
  });

  useEffect(() => {
    if (!historyReadyRef.current) {
      historyReadyRef.current = true;
      // A reload keeps its entries; otherwise put the dashboard under the opening page.
      if (window.history.state?.splitrDepth === undefined) {
        window.history.replaceState(
          { splitrNav: "dashboard", splitrGroupId: null, splitrDepth: 0 },
          "",
          activeNav === "dashboard"
            ? `${window.location.pathname}${window.location.search}`
            : window.location.pathname
        );
      }
      pageDepthRef.current =
        activeNav === "dashboard" ? 0 : window.history.state.splitrDepth || 1;
      if (activeNav !== "dashboard") {
        writePageRef.current({
          splitrNav: activeNav,
          splitrGroupId: activeGroupId,
          splitrDepth: pageDepthRef.current,
        });
      }
      lastNavRef.current = { nav: activeNav, groupId: activeGroupId };
      return;
    }

    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      lastNavRef.current = { nav: activeNav, groupId: activeGroupId };
      return;
    }

    if (
      lastNavRef.current.nav !== activeNav ||
      lastNavRef.current.groupId !== activeGroupId
    ) {
      pageDepthRef.current = depthFor(
        activeNav,
        lastNavRef.current.nav,
        pageDepthRef.current
      );
      lastNavRef.current = { nav: activeNav, groupId: activeGroupId };
      const page = {
        splitrNav: activeNav,
        splitrGroupId: activeGroupId,
        splitrDepth: pageDepthRef.current,
      };
      // Still climbing: just change what gets written on arrival.
      if (pendingRef.current) pendingRef.current = page;
      else writePageRef.current(page);
    }
  }, [activeNav, activeGroupId]);

  useEffect(() => {
    if (anyOverlayOpen && !prevOverlayOpenRef.current && !pendingRef.current) {
      window.history.pushState(
        {
          splitrModal: true,
          splitrNav: activeNav,
          splitrGroupId: activeGroupId,
          splitrDepth: pageDepthRef.current + 1,
        },
        "",
        window.location.href
      );
    } else if (
      !anyOverlayOpen &&
      prevOverlayOpenRef.current &&
      !pendingRef.current &&
      window.history.state?.splitrModal
    ) {
      skipNextPopRef.current = true;
      window.history.back();
    }
    prevOverlayOpenRef.current = anyOverlayOpen;
  }, [anyOverlayOpen, activeNav, activeGroupId]);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const pending = pendingRef.current;
      if (pending) {
        pendingRef.current = null;
        writePageRef.current(pending);
        return;
      }

      if (skipNextPopRef.current) {
        skipNextPopRef.current = false;
        return;
      }

      if (anyOverlayOpenRef.current) {
        const closed = onCloseAllOverlaysRef.current();
        if (closed === false) {
          // The sheet stays open (it's asking "Discard changes?"): restore
          // the sheet's history entry that this Back press just consumed.
          window.history.pushState(
            {
              splitrModal: true,
              splitrNav: lastNavRef.current.nav,
              splitrGroupId: lastNavRef.current.groupId,
              splitrDepth: pageDepthRef.current + 1,
            },
            "",
            window.location.href
          );
        }
        return;
      }

      const rawNav = e.state?.splitrNav;
      const targetNav: NavSection =
        typeof rawNav === "string" && VALID_NAV_SECTIONS.has(rawNav)
          ? (rawNav as NavSection)
          : "dashboard";
      const targetGroupId = (e.state?.splitrGroupId as string | null) ?? null;
      pageDepthRef.current = e.state?.splitrDepth ?? 0;
      const unchanged =
        lastNavRef.current.nav === targetNav &&
        lastNavRef.current.groupId === targetGroupId;
      // If the page doesn't change, the nav effect won't run to clear the
      // flag — leaving it set would swallow the user's next navigation.
      isPoppingRef.current = !unchanged;
      lastNavRef.current = { nav: targetNav, groupId: targetGroupId };
      onRestoreNavRef.current(targetNav, targetGroupId);
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
}
