import { useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  LayoutGrid,
  Activity,
  Users,
  Plus,
  LogOut,
  RefreshCw,
  X,
  Home,
  Plane,
  Utensils,
  Folder,
  Pencil,
  Check,
  Smartphone,
} from "lucide-react";
import { hasTrustedAccountToken, isTokenForUser, useAppStore } from "@/utils/store";
import { useAccountKeyReady, useSplitrData } from "@/queries/useSplitrQueries";
import { computeGroupBalances, formatINR } from "@/utils/ledger";

function getGroupIcon(category: string) {
  const c = category.toLowerCase();
  if (["trip", "travel", "vacation"].includes(c)) return Plane;
  if (["rent", "apartment", "house", "home"].includes(c)) return Home;
  if (["food", "restaurant", "groceries"].includes(c)) return Utensils;
  return Folder;
}

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNewExpense: () => void;
  onNewGroup: () => void;
  onOpenIdentity: () => void;
  onOpenAccountLink: () => void;
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
  onNewExpense,
  onNewGroup,
  onOpenIdentity,
  onOpenAccountLink,
}: SidebarProps) {
  const {
    currentUser,
    accountKeyTrusted,
    tokens,
    pendingQueue,
    activeNav,
    activeGroupId,
    isSyncingQueue,
    isOnline,
    pendingApprovalRequest,
    approvalStatus,
    setActiveNav,
    flushQueue,
    renameCurrentUser,
    logoutUser,
    pushToast,
  } = useAppStore();

  const { groups, expenses, settlements, isFetching, refreshAll } = useSplitrData();
  const accountKeyReady = useAccountKeyReady();

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");

  const currentUserId = currentUser?.id ?? "";
  const visibleGroups = groups.filter((g) => isTokenForUser(tokens[g.id], currentUserId));
  const canCreateExpense =
    !!currentUser &&
    visibleGroups.some((g) => isTokenForUser(tokens[g.id], currentUserId, true));

  const handleNav = (
    nav: "dashboard" | "activity" | "friends" | "group",
    groupId?: string
  ) => {
    setActiveNav(nav, groupId ?? null);
    onCloseMobile();
  };

  const content = (
    <aside className="w-[240px] h-full bg-[#FFFFFF] border-r border-[#E4E4E7] flex flex-col justify-between select-none">
      <div className="p-3.5 space-y-5 overflow-y-auto">
        {/* Top Brand Row */}
        <div className="flex items-center justify-between px-1.5 pt-0.5">
          <div className="flex items-center gap-2">
            <BrandLogo size={24} />
            <span className="font-semibold text-[14px] tracking-tight text-[#09090B]">
              Splitr
            </span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FAFAFA] border border-[#E4E4E7] text-[#71717A]">
              INR
            </span>
          </div>
          <div className="flex items-center gap-1">
            {currentUser && (
              <button
                onClick={() => void refreshAll()}
                disabled={isFetching}
                aria-label="Sync from server"
                className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded text-[#52525B] hover:text-[#09090B] hover:bg-[#FAFAFA] disabled:opacity-40 cursor-pointer"
                title="Sync from server"
              >
                <RefreshCw size={13} className={isFetching ? "animate-spin" : ""} />
              </button>
            )}
            <button
              onClick={onCloseMobile}
              className="lg:hidden min-w-[32px] min-h-[32px] flex items-center justify-center rounded text-[#52525B] hover:text-[#09090B] hover:bg-[#FAFAFA]"
              aria-label="Close sidebar"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Primary CTA: New Expense */}
        <button
          onClick={() => {
            onNewExpense();
            onCloseMobile();
          }}
          disabled={!canCreateExpense}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#09090B] text-white text-[13px] font-medium hover:bg-[#18181B] active:scale-[0.99] transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Plus size={15} strokeWidth={2.2} />
            New Expense
          </span>
          <kbd className="text-[10px] font-mono-nums px-1.5 py-0.5 rounded bg-white/15 text-white/90 border border-white/10">
            N
          </kbd>
        </button>

        {/* Main Navigation */}
        <nav className="space-y-0.5">
          <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
            Workspace
          </p>
          {[
            { id: "dashboard" as const, label: "Dashboard", Icon: LayoutGrid },
            { id: "activity" as const, label: "Activity", Icon: Activity },
            { id: "friends" as const, label: "Friends", Icon: Users },
          ].map(({ id, label, Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                onClick={() => handleNav(id)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[#FAFAFA] text-[#09090B] border border-[#E4E4E7]"
                    : "text-[#71717A] hover:text-[#09090B] hover:bg-[#FAFAFA] border border-transparent"
                }`}
              >
                <Icon size={15} strokeWidth={1.75} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Groups Section */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 pb-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
              Groups
            </p>
            <button
              onClick={() => {
                onNewGroup();
                onCloseMobile();
              }}
              aria-label="New Group"
              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded text-[#52525B] hover:text-[#09090B] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
              title="New Group"
            >
              <Plus size={14} />
            </button>
          </div>

          {visibleGroups.length === 0 ? (
            <p className="px-2.5 py-2 text-[12px] text-[#71717A]">
              {groups.length > 0 ? "Verify device to unlock groups" : "No groups yet"}
            </p>
          ) : (
            <div className="space-y-1">
              {visibleGroups.map((group) => {
                const gExpenses = expenses.filter((e) => e.groupId === group.id);
                const gSettlements = settlements.filter((s) => s.groupId === group.id);
                const balances = computeGroupBalances(
                  group.memberIds,
                  gExpenses,
                  gSettlements
                );
                const net = currentUserId ? balances[currentUserId] ?? 0 : 0;
                const isSelected = activeNav === "group" && activeGroupId === group.id;
                const GIcon = getGroupIcon(group.category);

                return (
                  <button
                    key={group.id}
                    onClick={() => handleNav("group", group.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#FAFAFA] text-[#09090B] border border-[#E4E4E7] font-medium"
                        : "text-[#09090B]/80 hover:text-[#09090B] hover:bg-[#FAFAFA] border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <GIcon
                        size={14}
                        strokeWidth={1.75}
                        className="text-[#71717A] flex-shrink-0"
                      />
                      <span className="truncate">{group.name}</span>
                    </span>

                    <span
                      className={`text-[11px] font-mono-nums font-medium flex-shrink-0 ${
                        net > 0.01
                          ? "text-[#047857]"
                          : net < -0.01
                          ? "text-[#BE123C]"
                          : "text-[#52525B]"
                      }`}
                    >
                      {Math.abs(net) < 0.01 ? "Settled" : formatINR(net, true)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-[#E4E4E7] space-y-2">
        {/* Connection & Offline Queue Status */}
        <div className="px-2 py-1.5 rounded-lg bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#09090B]">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                !isOnline
                  ? "bg-[#F43F5E]"
                  : pendingQueue.length > 0 || isSyncingQueue
                  ? "bg-amber-500 animate-pulse"
                  : "bg-[#10B981]"
              }`}
            />
            {!isOnline
              ? "Offline"
              : isSyncingQueue
              ? "Syncing..."
              : pendingQueue.length > 0
              ? `${pendingQueue.length} pending`
              : "Synced"}
          </span>

          {isOnline && pendingQueue.length > 0 && !isSyncingQueue && (
            <button
              onClick={() => flushQueue()}
              className="text-[11px] font-medium text-[#09090B] underline cursor-pointer"
            >
              Sync now
            </button>
          )}
        </div>

        {currentUser ? (
          <>
            <div className="flex items-center gap-2.5 px-1.5">
              <div className="w-7 h-7 rounded-full bg-[#FAFAFA] border border-[#E4E4E7] flex items-center justify-center text-[11px] font-semibold text-[#09090B] flex-shrink-0">
                {currentUser.name[0]?.toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                {editingName ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!nameInput.trim()) return;
                      try {
                        await renameCurrentUser(nameInput);
                        setEditingName(false);
                      } catch (err) {
                        pushToast(
                          err instanceof Error ? err.message : "Could not update name",
                          "error"
                        );
                      }
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setEditingName(false);
                        }
                      }}
                      className="w-full px-1.5 py-0.5 rounded border border-[#E4E4E7] text-[12px] focus:outline-none focus:border-[#09090B]"
                    />
                    <button
                      type="submit"
                      aria-label="Save display name"
                      className="min-w-[28px] min-h-[28px] flex items-center justify-center text-[#047857] cursor-pointer"
                      title="Save"
                    >
                      <Check size={12} />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1">
                    <p className="text-[12px] font-medium text-[#09090B] truncate">
                      {currentUser.name}
                    </p>
                    <button
                      onClick={() => {
                        setNameInput(currentUser.name);
                        setEditingName(true);
                      }}
                      aria-label="Edit your display name"
                      className="min-w-[26px] min-h-[26px] flex items-center justify-center text-[#52525B] hover:text-[#09090B] cursor-pointer"
                      title="Edit your display name"
                    >
                      <Pencil size={10} />
                    </button>
                  </div>
                )}
                <p className="text-[11px] text-[#71717A] truncate">
                  {currentUser.email}
                </p>
              </div>
            </div>
            {hasTrustedAccountToken(tokens, currentUserId, accountKeyReady, accountKeyTrusted) &&
              !pendingApprovalRequest &&
              !approvalStatus && (
              <button
                onClick={() => {
                  onOpenAccountLink();
                  onCloseMobile();
                }}
                className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] text-[#09090B] font-medium hover:bg-[#FAFAFA] transition-colors cursor-pointer"
              >
                <Smartphone size={12} />
                Link Another Device
              </button>
            )}
            <button
              onClick={logoutUser}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] text-[#71717A] hover:text-[#09090B] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
            >
              <LogOut size={12} />
              Switch account
            </button>
          </>
        ) : (
          <button
            onClick={onOpenIdentity}
            className="w-full py-1.5 px-2.5 rounded-lg bg-[#09090B] text-white text-[12px] font-medium hover:bg-[#18181B] cursor-pointer"
          >
            Identify yourself
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-screen sticky top-0 flex-shrink-0">
        {content}
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/25" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
