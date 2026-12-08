import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { hasTrustedAccountToken, isTokenForUser, useAppStore } from "@/core/store";
import type {
  DebtEdge,
  Expense,
  Group,
  Person,
  Settlement,
} from "@/core/types";
import { BrandLogo } from "@/ui/BrandLogo";
import { Icon } from "@/ui/Icon";
import { SNAPPY_SPRING } from "@/ui/motion";
import { PullToRefresh } from "@/ui/PullToRefresh";
import { ToastStack } from "@/ui/ToastStack";
import {
  MobileAccountSheet,
  Sidebar,
} from "@/features/shell/Sidebar";
import { RightInspector } from "@/features/shell/RightInspector";

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export interface AppShellProps {
  groups: Group[];
  people: Person[];
  expenses: Expense[];
  settlements: Settlement[];
  hasTrustedAccountAccess?: boolean;
  pairingRefreshKey?: number;
  isFetching?: boolean;
  /** Last refresh failed (data on screen may be stale). */
  syncError?: string | null;
  unreadNudgesCount?: number;
  selectedFriend?: Person | null;
  splittingFriendId?: string | null;
  banners?: ReactNode;
  children: ReactNode;
  onRefresh?: () => void | Promise<void>;
  onNewExpense: () => void;
  onNewGroup: () => void;
  onOpenIdentity: () => void;
  onOpenAccountLink: () => void;
  onOpenVerify?: () => void;
  onSettleEdge: (edge: DebtEdge, groupId: string) => void;
  onJoinGroup?: (groupId: string) => void;
  onSplitWithFriend?: (friend: Person) => void;
}

/**
 * Responsive application shell:
 * - Mobile (< 768px): Sticky top header + 5-slot bottom navigation dock + profile sheet
 * - Tablet & Desktop (>= 768px): 3-column Stitch workspace (Sidebar + Main + RightInspector)
 */
export function AppShell({
  groups,
  people,
  expenses,
  settlements,
  hasTrustedAccountAccess,
  pairingRefreshKey = 0,
  isFetching = false,
  syncError = null,
  unreadNudgesCount = 0,
  selectedFriend = null,
  splittingFriendId = null,
  banners,
  children,
  onRefresh,
  onNewExpense,
  onNewGroup,
  onOpenIdentity,
  onOpenAccountLink,
  onOpenVerify,
  onSettleEdge,
  onJoinGroup,
  onSplitWithFriend,
}: AppShellProps) {
  const {
    currentUser,
    accountKeyTrusted,
    tokens,
    pendingQueue,
    activeNav,
    activeGroupId,
    isSyncingQueue,
    isOnline,
    setActiveNav,
    flushQueue,
  } = useAppStore();

  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("splitr-sidebar-collapsed") === "1";
    } catch {
      return false;
    }
  });

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("splitr-sidebar-collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  // Page changes: start the new page at the top, move focus to its heading so
  // screen-reader and keyboard users land on the new content, and keep the
  // tab title in sync. Skipped on first mount (initial load keeps its focus).
  const mainRef = useRef<HTMLElement>(null);
  const pageKey = `${activeNav}:${activeNav === "group" ? (activeGroupId ?? "") : ""}`;
  const lastPageKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const isFirst = lastPageKeyRef.current === null;
    lastPageKeyRef.current = pageKey;
    let raf = 0;
    let tries = 0;
    const settle = () => {
      // First h1 actually rendered at this breakpoint (pages may carry a
      // mobile-only and a desktop-only heading).
      const headings = Array.from(
        mainRef.current?.querySelectorAll<HTMLElement>("h1") ?? []
      );
      const heading =
        headings.find((h) => h.getClientRects().length > 0) ?? headings[0];
      // Lazy pages render after a Suspense fallback; wait briefly for them.
      if (!heading && tries++ < 30) {
        raf = window.requestAnimationFrame(settle);
        return;
      }
      const label = heading?.textContent?.trim();
      document.title = label ? `${label} · Splitr` : "Splitr — Expense Ledger";
      if (isFirst || !heading) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    };
    if (!isFirst) {
      try {
        window.scrollTo(0, 0);
      } catch {
        // Not available in some test environments
      }
    }
    raf = window.requestAnimationFrame(settle);
    return () => window.cancelAnimationFrame(raf);
  }, [pageKey]);

  const currentUserId = currentUser?.id ?? "";
  const trustedAccess =
    hasTrustedAccountAccess ??
    hasTrustedAccountToken(tokens, currentUserId, false, accountKeyTrusted);

  const visibleGroups = groups.filter((g) =>
    isTokenForUser(tokens[g.id], currentUserId)
  );
  const canCreateExpense =
    !!currentUser &&
    visibleGroups.some(
      (g) => !g.archivedAt && isTokenForUser(tokens[g.id], currentUserId, true)
    );

  const renderMobileStatusPill = () => {
    if (!isOnline) {
      return (
        <span className="min-h-[48px] min-w-0 inline-flex items-center">
          <span className="inline-flex items-center gap-1.5 max-w-[140px] truncate px-2.5 py-1 rounded-full bg-amber-tint text-on-amber-tint text-label-sm font-semibold">
            <span className="w-2 h-2 rounded-full bg-amber shrink-0" aria-hidden="true" />
            <span className="truncate">
              Offline{pendingQueue.length > 0 ? ` • ${pendingQueue.length} pending` : ""}
            </span>
          </span>
        </span>
      );
    }

    if (isSyncingQueue) {
      return (
        <span className="min-h-[48px] min-w-0 inline-flex items-center">
          <span className="inline-flex items-center gap-1.5 max-w-[140px] truncate px-2.5 py-1 rounded-full bg-amber-tint text-on-amber-tint text-label-sm font-semibold">
            <span
              className="w-2 h-2 rounded-full bg-amber motion-safe:animate-pulse shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">Syncing</span>
          </span>
        </span>
      );
    }

    if (pendingQueue.length > 0) {
      return (
        <button
          type="button"
          onClick={() => void flushQueue()}
          className="min-h-[48px] min-w-0 inline-flex items-center rounded-full cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <span className="inline-flex items-center gap-1.5 max-w-[140px] truncate px-2.5 py-1 rounded-full bg-amber-tint text-on-amber-tint text-label-sm font-semibold">
            <span className="w-2 h-2 rounded-full bg-amber shrink-0" aria-hidden="true" />
            <span className="truncate">{pendingQueue.length} pending</span>
          </span>
        </button>
      );
    }

    if (syncError && !isFetching) {
      // Don't claim "Synced" when the last refresh failed: data may be stale.
      return (
        <button
          type="button"
          onClick={() => (onRefresh ? void onRefresh() : undefined)}
          aria-label="Couldn't refresh. Tap to retry"
          title={syncError}
          className="min-h-[48px] min-w-0 inline-flex items-center rounded-full cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
        >
          <span className="inline-flex items-center gap-1.5 max-w-[140px] truncate px-2.5 py-1 rounded-full bg-amber-tint text-on-amber-tint text-label-sm font-semibold">
            <span className="w-2 h-2 rounded-full bg-amber shrink-0" aria-hidden="true" />
            <span className="truncate">Not refreshed</span>
          </span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => (onRefresh ? void onRefresh() : undefined)}
        disabled={isFetching}
        aria-label={isFetching ? "Refreshing" : "Synced. Tap to refresh"}
        className="min-h-[48px] min-w-0 inline-flex items-center rounded-full cursor-pointer disabled:cursor-default focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <span className="inline-flex items-center gap-1.5 max-w-[140px] truncate px-2.5 py-1 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface-muted text-label-sm font-semibold">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isFetching ? "bg-light-outline-strong motion-safe:animate-pulse" : "bg-emerald"
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{isFetching ? "Refreshing" : "Synced"}</span>
        </span>
      </button>
    );
  };

  return (
    <div
      className={`min-h-screen w-full overflow-x-clip bg-alabaster text-light-on-surface md:grid md:transition-[grid-template-columns] md:duration-200 md:ease-out ${
        sidebarCollapsed
          ? "md:grid-cols-[68px_minmax(0,1fr)_248px] lg:grid-cols-[68px_minmax(0,1fr)_300px] xl:grid-cols-[68px_minmax(0,1fr)_320px]"
          : "md:grid-cols-[200px_minmax(0,1fr)_248px] lg:grid-cols-[232px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_320px]"
      }`}
    >
      {/* Mobile Sticky Top Header (< 768px) */}
      <header className="md:hidden sticky top-0 z-30 h-[calc(3.5rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] bg-alabaster border-b border-warm-stone pl-[max(clamp(0.75rem,3.5vw,1rem),env(safe-area-inset-left,0px))] pr-[max(clamp(0.75rem,3.5vw,1rem),env(safe-area-inset-right,0px))] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BrandLogo size={28} />
          <span className="font-semibold text-title-md tracking-tight text-light-on-surface truncate">
            Splitr
          </span>
        </div>

        <div className="flex items-center gap-2 min-w-0 shrink-0">
          {renderMobileStatusPill()}

          <button
            type="button"
            onClick={() => {
              if (currentUser) {
                setProfileSheetOpen(true);
              } else {
                onOpenIdentity();
              }
            }}
            aria-label={currentUser ? `${currentUser.name} account menu` : "Sign in"}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-label-sm font-semibold shrink-0 cursor-pointer transition-transform duration-100 active:scale-95 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            {currentUser ? getInitials(currentUser.name) : "?"}
          </button>
        </div>
      </header>

      {/* Desktop Left Sidebar (>= 768px) */}
      <Sidebar
        groups={groups}
        expenses={expenses}
        settlements={settlements}
        hasTrustedAccountAccess={trustedAccess}
        isFetching={isFetching}
        collapsed={sidebarCollapsed}
        unreadNudgesCount={unreadNudgesCount}
        onToggleCollapse={toggleSidebar}
        onRefresh={onRefresh}
        onNewExpense={onNewExpense}
        onNewGroup={onNewGroup}
        onOpenIdentity={onOpenIdentity}
        onOpenVerify={onOpenVerify}
      />

      {/* Center Main Feed */}
      <main
        ref={mainRef}
        className={`min-w-0 w-full max-w-[480px] mx-auto pl-[max(clamp(0.75rem,3.5vw,1rem),env(safe-area-inset-left,0px))] pr-[max(clamp(0.75rem,3.5vw,1rem),env(safe-area-inset-right,0px))] pt-4 pb-[calc(7.75rem+env(safe-area-inset-bottom,0px))] md:max-w-[920px] md:pt-5 md:pb-5 ${
          sidebarCollapsed
            ? "md:pl-12 md:pr-4 lg:pl-14 lg:pr-6"
            : "md:px-4 lg:px-6"
        }`}
      >
        {banners && <div className="mb-5 space-y-3 min-w-0">{banners}</div>}
        {children}
      </main>

      {/* Desktop Right Context inspector (>= 768px) */}
      <RightInspector
        groups={groups}
        people={people}
        expenses={expenses}
        settlements={settlements}
        hasTrustedAccountAccess={trustedAccess}
        pairingRefreshKey={pairingRefreshKey}
        selectedFriend={selectedFriend}
        splittingFriendId={splittingFriendId}
        onSettleEdge={onSettleEdge}
        onJoinGroup={onJoinGroup}
        onSplitWithFriend={onSplitWithFriend}
      />

      {/* Mobile Fixed 5-Slot Bottom Navigation Dock with Concentric Cradled FAB (< 768px) */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 pointer-events-none"
      >
        <div className="relative max-w-[480px] mx-auto pointer-events-auto">
          {/* Background dock strip with exact concentric SVG cradle wrapping the + FAB */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 bottom-0 flex flex-col pointer-events-none"
          >
            <div className="flex items-stretch h-[56px]">
              <div className="flex-1 bg-light-surface-card border-t border-warm-stone" />
              <svg
                width="116"
                height="56"
                viewBox="0 0 116 56"
                fill="none"
                className="shrink-0 block"
              >
                <path
                  d="M 0 0.5 L 12.69 0.5 A 12 12 0 0 1 24.26 9.31 A 35 35 0 0 0 91.74 9.31 A 12 12 0 0 1 103.31 0.5 L 116 0.5 L 116 56 L 0 56 Z"
                  className="fill-light-surface-card"
                />
                <path
                  d="M 0 0.5 L 12.69 0.5 A 12 12 0 0 1 24.26 9.31 A 35 35 0 0 0 91.74 9.31 A 12 12 0 0 1 103.31 0.5 L 116 0.5"
                  className="stroke-warm-stone"
                  strokeWidth="1"
                />
              </svg>
              <div className="flex-1 bg-light-surface-card border-t border-warm-stone" />
            </div>
            <div className="flex-1 bg-light-surface-card" />
          </div>

          {/* Elevated Obsidian + FAB centered strictly at (50%, 0) of the cradle */}
          <motion.button
            type="button"
            onClick={onNewExpense}
            aria-disabled={!canCreateExpense || undefined}
            aria-label="New expense"
            whileTap={canCreateExpense ? { scale: 0.92 } : undefined}
            transition={SNAPPY_SPRING}
            className="absolute -top-7 left-1/2 -translate-x-1/2 z-20 w-14 h-14 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center shadow-md ring-1 ring-obsidian/10 aria-disabled:bg-light-outline-strong aria-disabled:text-light-on-surface-muted aria-disabled:shadow-none aria-disabled:ring-0 aria-disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <Icon name="add" size={24} />
          </motion.button>

          <div className="relative z-10 grid grid-cols-5 items-end pl-[max(0.25rem,env(safe-area-inset-left,0px))] pr-[max(0.25rem,env(safe-area-inset-right,0px))] sm:pl-[max(0.5rem,env(safe-area-inset-left,0px))] sm:pr-[max(0.5rem,env(safe-area-inset-right,0px))] pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {/* Slot 1: Dashboard */}
            <button
              type="button"
              aria-current={
                activeNav === "dashboard" || activeNav === "group"
                  ? "page"
                  : undefined
              }
              onClick={() => setActiveNav("dashboard", null)}
              className={`relative min-w-0 min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                activeNav === "dashboard" || activeNav === "group"
                  ? "text-light-on-surface"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 w-6 h-0.5 rounded-full bg-obsidian origin-center transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
                  activeNav === "dashboard" || activeNav === "group"
                    ? "scale-x-100 opacity-100"
                    : "scale-x-0 opacity-0"
                }`}
              />
              <Icon name="grid_view" size={22} />
              <span className="whitespace-nowrap leading-none text-[clamp(0.625rem,0.58rem+0.25vw,0.6875rem)] font-semibold">
                Dashboard
              </span>
            </button>

            {/* Slot 2: Activity */}
            <button
              type="button"
              aria-current={activeNav === "activity" ? "page" : undefined}
              aria-label={
                unreadNudgesCount > 0
                  ? `Activity (${unreadNudgesCount} unread)`
                  : "Activity"
              }
              onClick={() => setActiveNav("activity", null)}
              className={`relative min-w-0 min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                activeNav === "activity"
                  ? "text-light-on-surface"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 w-6 h-0.5 rounded-full bg-obsidian origin-center transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
                  activeNav === "activity"
                    ? "scale-x-100 opacity-100"
                    : "scale-x-0 opacity-0"
                }`}
              />
              <span className="relative inline-flex">
                <Icon name="receipt_long" size={22} />
                {unreadNudgesCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full bg-coral"
                  />
                )}
              </span>
              <span className="whitespace-nowrap leading-none text-[clamp(0.625rem,0.58rem+0.25vw,0.6875rem)] font-semibold">
                Activity
              </span>
            </button>

            {/* Slot 3: Spacer under the concentric cradled + FAB */}
            <div aria-hidden="true" className="h-[48px]" />

            {/* Slot 4: Friends */}
            <button
              type="button"
              aria-current={activeNav === "friends" ? "page" : undefined}
              onClick={() => setActiveNav("friends", null)}
              className={`relative min-w-0 min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                activeNav === "friends"
                  ? "text-light-on-surface"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 w-6 h-0.5 rounded-full bg-obsidian origin-center transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
                  activeNav === "friends"
                    ? "scale-x-100 opacity-100"
                    : "scale-x-0 opacity-0"
                }`}
              />
              <Icon name="group" size={22} />
              <span className="whitespace-nowrap leading-none text-[clamp(0.625rem,0.58rem+0.25vw,0.6875rem)] font-semibold">
                Friends
              </span>
            </button>

            {/* Slot 5: Devices (or Verify when untrusted; disabled when signed out) */}
            {trustedAccess ? (
              <button
                type="button"
                aria-current={activeNav === "devices" ? "page" : undefined}
                onClick={() => setActiveNav("devices", null)}
                className={`relative min-w-0 min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                  activeNav === "devices"
                    ? "text-light-on-surface"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 w-6 h-0.5 rounded-full bg-obsidian origin-center transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
                    activeNav === "devices"
                      ? "scale-x-100 opacity-100"
                      : "scale-x-0 opacity-0"
                  }`}
                />
                <Icon name="devices" size={22} />
                <span className="whitespace-nowrap leading-none text-[clamp(0.625rem,0.58rem+0.25vw,0.6875rem)] font-semibold">
                  Devices
                </span>
              </button>
            ) : currentUser ? (
              <button
                type="button"
                aria-current={activeNav === "devices" ? "page" : undefined}
                onClick={() =>
                  onOpenVerify ? onOpenVerify() : setActiveNav("devices", null)
                }
                className={`relative min-w-0 min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                  activeNav === "devices"
                    ? "text-light-on-surface"
                    : "text-on-amber-tint hover:text-light-on-surface"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 w-6 h-0.5 rounded-full bg-obsidian origin-center transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
                    activeNav === "devices"
                      ? "scale-x-100 opacity-100"
                      : "scale-x-0 opacity-0"
                  }`}
                />
                <Icon name="lock" size={22} />
                <span className="whitespace-nowrap leading-none text-[clamp(0.625rem,0.58rem+0.25vw,0.6875rem)] font-semibold">
                  Verify
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="relative min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-light-on-surface-muted opacity-35 cursor-not-allowed"
              >
                <Icon name="devices" size={22} />
                <span className="whitespace-nowrap leading-none text-[clamp(0.625rem,0.58rem+0.25vw,0.6875rem)] font-semibold">
                  Devices
                </span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Mobile Profile & Sync Quick-Menu Sheet */}
      <MobileAccountSheet
        isOpen={profileSheetOpen}
        onClose={() => setProfileSheetOpen(false)}
        hasTrustedAccountAccess={trustedAccess}
        isFetching={isFetching}
        onRefresh={onRefresh}
        onOpenIdentity={onOpenIdentity}
        onOpenAccountLink={onOpenAccountLink}
      />

      {/* Touch pull-to-refresh (window scroller); replaces the native reload gesture */}
      {onRefresh && <PullToRefresh onRefresh={onRefresh} disabled={profileSheetOpen} />}

      {/* Floating Toasts */}
      <ToastStack />
    </div>
  );
}
