import { useEffect, useRef } from "react";
import type { NavSection } from "@/core/types";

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
]);

function buildNavUrl(nav: NavSection, groupId: string | null): string {
  return nav === "group" && groupId
    ? `${window.location.pathname}?group=${groupId}`
    : window.location.pathname;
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

  const anyOverlayOpenRef = useRef(anyOverlayOpen);
  anyOverlayOpenRef.current = anyOverlayOpen;
  const prevOverlayOpenRef = useRef(false);

  const onCloseAllOverlaysRef = useRef(onCloseAllOverlays);
  onCloseAllOverlaysRef.current = onCloseAllOverlays;
  const onRestoreNavRef = useRef(onRestoreNav);
  onRestoreNavRef.current = onRestoreNav;

  useEffect(() => {
    if (!historyReadyRef.current) {
      historyReadyRef.current = true;
      // Ensure Dashboard sits at the base of the history stack in standalone PWA mode
      if (activeNav !== "dashboard") {
        window.history.replaceState(
          { splitrNav: "dashboard", splitrGroupId: null },
          "",
          window.location.pathname
        );
        window.history.pushState(
          { splitrNav: activeNav, splitrGroupId: activeGroupId },
          "",
          buildNavUrl(activeNav, activeGroupId)
        );
      } else {
        window.history.replaceState(
          { splitrNav: "dashboard", splitrGroupId: null },
          "",
          `${window.location.pathname}${window.location.search}`
        );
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
      lastNavRef.current = { nav: activeNav, groupId: activeGroupId };
      const pageState = { splitrNav: activeNav, splitrGroupId: activeGroupId };
      const pageUrl = buildNavUrl(activeNav, activeGroupId);
      if (window.history.state?.splitrModal) {
        // Navigating from inside a sheet (e.g. create group, "Open in Group").
        // Pushing here would bury the sheet's history entry under the new
        // page: back would then land on a stale entry and the next back press
        // would do nothing. Replace the sheet entry with the page instead, and
        // re-add a sheet entry on top if a sheet is still open.
        window.history.replaceState(pageState, "", pageUrl);
        if (anyOverlayOpenRef.current) {
          window.history.pushState(
            { splitrModal: true, ...pageState },
            "",
            pageUrl
          );
        }
      } else {
        window.history.pushState(pageState, "", pageUrl);
      }
    }
  }, [activeNav, activeGroupId]);

  useEffect(() => {
    if (anyOverlayOpen && !prevOverlayOpenRef.current) {
      window.history.pushState(
        { splitrModal: true, splitrNav: activeNav, splitrGroupId: activeGroupId },
        "",
        window.location.href
      );
    } else if (
      !anyOverlayOpen &&
      prevOverlayOpenRef.current &&
      window.history.state?.splitrModal
    ) {
      skipNextPopRef.current = true;
      window.history.back();
    }
    prevOverlayOpenRef.current = anyOverlayOpen;
  }, [anyOverlayOpen, activeNav, activeGroupId]);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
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
