import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LayoutGroup, motion } from "motion/react";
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
  selectedFriend?: Person | null;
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
  selectedFriend = null,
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

  const currentUserId = currentUser?.id ?? "";
  const trustedAccess =
    hasTrustedAccountAccess ??
    hasTrustedAccountToken(tokens, currentUserId, false, accountKeyTrusted);

  const visibleGroups = groups.filter((g) =>
    isTokenForUser(tokens[g.id], currentUserId)
  );
  const canCreateExpense =
    !!currentUser &&
    visibleGroups.some((g) => isTokenForUser(tokens[g.id], currentUserId, true));

  const renderMobileStatusPill = () => {
    if (!isOnline) {
      return (
        <span className="min-h-[48px] inline-flex items-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-tint text-on-amber-tint text-[12px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-amber shrink-0" aria-hidden="true" />
            <span>
              Offline{pendingQueue.length > 0 ? ` • ${pendingQueue.length} pending` : ""}
            </span>
          </span>
        </span>
      );
    }

    if (isSyncingQueue) {
      return (
        <span className="min-h-[48px] inline-flex items-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-tint text-on-amber-tint text-[12px] font-semibold">
            <span
              className="w-2 h-2 rounded-full bg-amber animate-pulse shrink-0"
              aria-hidden="true"
            />
            <span>Syncing</span>
          </span>
        </span>
      );
    }

    if (pendingQueue.length > 0) {
      return (
        <button
          type="button"
          onClick={() => void flushQueue()}
          className="min-h-[48px] inline-flex items-center cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-tint text-on-amber-tint text-[12px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-amber shrink-0" aria-hidden="true" />
            <span>{pendingQueue.length} pending</span>
          </span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => (onRefresh ? void onRefresh() : undefined)}
        className="min-h-[48px] inline-flex items-center cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface-muted text-[12px] font-semibold">
          <span className="w-2 h-2 rounded-full bg-emerald shrink-0" aria-hidden="true" />
          <span>Synced</span>
        </span>
      </button>
    );
  };

  return (
    <div
      className={`min-h-screen bg-alabaster text-light-on-surface md:grid md:transition-[grid-template-columns] md:duration-200 md:ease-out ${
        sidebarCollapsed
          ? "md:grid-cols-[68px_minmax(0,1fr)_248px] lg:grid-cols-[68px_minmax(0,1fr)_300px] xl:grid-cols-[68px_minmax(0,1fr)_320px]"
          : "md:grid-cols-[200px_minmax(0,1fr)_248px] lg:grid-cols-[232px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_320px]"
      }`}
    >
      {/* Mobile Sticky Top Header (< 768px) */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-alabaster/95 backdrop-blur border-b border-warm-stone px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={28} />
          <span className="font-semibold text-[16px] tracking-tight text-light-on-surface">
            Splitr
          </span>
        </div>

        <div className="flex items-center gap-2">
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
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-obsidian text-on-obsidian flex items-center justify-center text-[12px] font-semibold shrink-0 cursor-pointer transition-transform duration-100 active:scale-95"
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
        onToggleCollapse={toggleSidebar}
        onRefresh={onRefresh}
        onNewExpense={onNewExpense}
        onNewGroup={onNewGroup}
        onOpenIdentity={onOpenIdentity}
        onOpenVerify={onOpenVerify}
      />

      {/* Center Main Feed */}
      <main
        className={`min-w-0 w-full max-w-[480px] mx-auto px-4 pt-4 pb-28 md:max-w-[920px] md:py-5 ${
          sidebarCollapsed
            ? "md:pl-12 md:pr-4 lg:pl-14 lg:pr-6"
            : "md:px-4 lg:px-6"
        }`}
      >
        {banners && <div className="mb-5 space-y-3">{banners}</div>}
        {children}
      </main>

      {/* Desktop Right Context Inspector (>= 768px) */}
      <RightInspector
        groups={groups}
        people={people}
        expenses={expenses}
        settlements={settlements}
        hasTrustedAccountAccess={trustedAccess}
        pairingRefreshKey={pairingRefreshKey}
        selectedFriend={selectedFriend}
        onSettleEdge={onSettleEdge}
        onJoinGroup={onJoinGroup}
        onSplitWithFriend={onSplitWithFriend}
      />

      {/* Mobile Fixed 5-Slot Bottom Navigation Dock with Concentric Cradled FAB (< 768px) */}
      <nav
        aria-label="Primary Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 pointer-events-none"
      >
        <div className="relative max-w-[480px] mx-auto pointer-events-auto">
          {/* Background dock strip with exact concentric SVG cradle wrapping the + FAB */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 bottom-0 flex flex-col pointer-events-none drop-shadow-[0_-8px_24px_rgba(18,19,22,0.08)]"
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
            disabled={!canCreateExpense}
            aria-label="New Expense"
            whileTap={canCreateExpense ? { scale: 0.92 } : undefined}
            transition={SNAPPY_SPRING}
            className="absolute -top-7 left-1/2 -translate-x-1/2 z-20 w-14 h-14 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center shadow-[0_6px_18px_rgba(18,19,22,0.22)] disabled:bg-light-outline-strong disabled:text-light-on-surface-muted disabled:shadow-none disabled:cursor-not-allowed cursor-pointer"
          >
            <Icon name="add" size={24} />
          </motion.button>

          <LayoutGroup id="mobile-dock">
            <div className="relative z-10 grid grid-cols-5 items-end px-2 pt-2 pb-[env(safe-area-inset-bottom,12px)]">
              {/* Slot 1: Dashboard */}
              <button
                type="button"
                aria-current={
                  activeNav === "dashboard" || activeNav === "group"
                    ? "page"
                    : undefined
                }
                onClick={() => setActiveNav("dashboard", null)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  activeNav === "dashboard" || activeNav === "group"
                    ? "text-light-on-surface"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                {(activeNav === "dashboard" || activeNav === "group") && (
                  <motion.span
                    layoutId="mobile-dock-active"
                    transition={SNAPPY_SPRING}
                    aria-hidden="true"
                    className="absolute top-0 w-6 h-0.5 rounded-full bg-obsidian"
                  />
                )}
                <Icon name="grid_view" size={22} />
                <span className="text-[11px] font-semibold">Dashboard</span>
              </button>

              {/* Slot 2: Activity */}
              <button
                type="button"
                aria-current={activeNav === "activity" ? "page" : undefined}
                onClick={() => setActiveNav("activity", null)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  activeNav === "activity"
                    ? "text-light-on-surface"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                {activeNav === "activity" && (
                  <motion.span
                    layoutId="mobile-dock-active"
                    transition={SNAPPY_SPRING}
                    aria-hidden="true"
                    className="absolute top-0 w-6 h-0.5 rounded-full bg-obsidian"
                  />
                )}
                <Icon name="receipt_long" size={22} />
                <span className="text-[11px] font-semibold">Activity</span>
              </button>

              {/* Slot 3: Spacer under the concentric cradled + FAB */}
              <div aria-hidden="true" className="h-[48px]" />

              {/* Slot 4: Friends */}
              <button
                type="button"
                aria-current={activeNav === "friends" ? "page" : undefined}
                onClick={() => setActiveNav("friends", null)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  activeNav === "friends"
                    ? "text-light-on-surface"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                {activeNav === "friends" && (
                  <motion.span
                    layoutId="mobile-dock-active"
                    transition={SNAPPY_SPRING}
                    aria-hidden="true"
                    className="absolute top-0 w-6 h-0.5 rounded-full bg-obsidian"
                  />
                )}
                <Icon name="group" size={22} />
                <span className="text-[11px] font-semibold">Friends</span>
              </button>

              {/* Slot 5: Devices (or Verify when untrusted; disabled when signed out) */}
              {trustedAccess ? (
                <button
                  type="button"
                  aria-current={activeNav === "devices" ? "page" : undefined}
                  onClick={() => setActiveNav("devices", null)}
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                    activeNav === "devices"
                      ? "text-light-on-surface"
                      : "text-light-on-surface-muted hover:text-light-on-surface"
                  }`}
                >
                  {activeNav === "devices" && (
                    <motion.span
                      layoutId="mobile-dock-active"
                      transition={SNAPPY_SPRING}
                      aria-hidden="true"
                      className="absolute top-0 w-6 h-0.5 rounded-full bg-obsidian"
                    />
                  )}
                  <Icon name="devices" size={22} />
                  <span className="text-[11px] font-semibold">Devices</span>
                </button>
              ) : currentUser ? (
                <button
                  type="button"
                  aria-current={activeNav === "devices" ? "page" : undefined}
                  onClick={() =>
                    onOpenVerify ? onOpenVerify() : setActiveNav("devices", null)
                  }
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                    activeNav === "devices"
                      ? "text-light-on-surface"
                      : "text-on-amber-tint hover:text-light-on-surface"
                  }`}
                >
                  {activeNav === "devices" && (
                    <motion.span
                      layoutId="mobile-dock-active"
                      transition={SNAPPY_SPRING}
                      aria-hidden="true"
                      className="absolute top-0 w-6 h-0.5 rounded-full bg-obsidian"
                    />
                  )}
                  <Icon name="lock" size={22} />
                  <span className="text-[11px] font-semibold">Verify</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-light-on-surface-muted opacity-35 cursor-not-allowed"
                >
                  <Icon name="devices" size={22} />
                  <span className="text-[11px] font-semibold">Devices</span>
                </button>
              )}
            </div>
          </LayoutGroup>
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

      {/* Floating Toasts */}
      <ToastStack />
    </div>
  );
}
