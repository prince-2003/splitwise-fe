import { useEffect, useMemo, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { copyToClipboard } from "@/lib/clipboard";
import {
  directLedgerConversionMessage,
  isDirectLedger,
} from "@/domain/directLedger";
import { formatLinkExpiry } from "@/domain/inviteExpiry";
import { computeGroupBalancesWithKitty, computeKittyRemainingPaise, formatINR } from "@/domain/ledger";
import { isTokenForUser, useAppStore } from "@/store";
import { Badge } from "@/components/Badge";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { ConfirmAction } from "@/components/ConfirmAction";
import { CurrencyText } from "@/components/CurrencyText";
import { Icon, type IconName } from "@/components/Icon";
import { SelectDropdown } from "@/components/SelectDropdown";
import { useSplitrData } from "@/lib/useSplitrData";
import { QR_BG, QR_FG } from "@/components/qrColors";

export interface GroupShareMembersModalProps {
  groupId: string | null;
  initialTab?: "share" | "members" | "settings";
  onClose: () => void;
  onAddMember?: (groupId: string) => void;
  onRecoverMember?: (personId: string, name: string) => void;
}

const GROUP_CATEGORIES: { id: string; label: string; icon: IconName }[] = [
  { id: "trip", label: "Trip", icon: "flight" },
  { id: "travel", label: "Travel", icon: "directions_car" },
  { id: "rent", label: "Rent", icon: "home" },
  { id: "food", label: "Food", icon: "restaurant" },
  { id: "default", label: "General", icon: "group" },
];

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function GroupShareMembersModal({
  groupId,
  initialTab = "share",
  onClose,
  onAddMember,
  onRecoverMember,
}: GroupShareMembersModalProps) {
  const {
    currentUser,
    tokens,
    fetchInviteLink,
    getInviteExpiry,
    sendMemberInvite,
    rotateInviteLink,
    kickMember,
    transferOwnership,
    updateGroup,
    archiveGroup,
    leaveGroup,
    pushToast,
  } = useAppStore();
  const { groups, people, expenses, settlements } = useSplitrData();

  const [activeTab, setActiveTab] = useState<"share" | "members" | "settings">(
    initialTab
  );
  const [link, setLink] = useState("");
  const [linkExpiresAt, setLinkExpiresAt] = useState<string | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [loadingLink, setLoadingLink] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [confirmingConversion, setConfirmingConversion] = useState(false);
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [groupNameInput, setGroupNameInput] = useState("");
  const [groupCategoryInput, setGroupCategoryInput] = useState("trip");
  const [kittyEnabledInput, setKittyEnabledInput] = useState(false);
  const [kittyHolderInput, setKittyHolderInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const group = groups.find((g) => g.id === groupId);

  useEffect(() => {
    setConfirmingConversion(false);
    if (!groupId) return;
    setActiveTab(initialTab);
  }, [groupId, initialTab]);

  useEffect(() => {
    if (!group) return;
    setGroupNameInput(group.name);
    setGroupCategoryInput(group.category || "trip");
    setKittyEnabledInput(Boolean(group.kittyEnabled));
    setKittyHolderInput(
      group.kittyHolder || group.owner || group.memberIds[0] || ""
    );
  }, [group]);

  useEffect(() => {
    if (!groupId) {
      setLink("");
      setLinkExpiresAt(null);
      setCopied(false);
      return;
    }
    let active = true;
    setCopied(false);
    setLoadingLink(true);
    fetchInviteLink(groupId)
      .then((url) => {
        if (!active) return;
        setLink(url);
        setLinkExpiresAt(getInviteExpiry(groupId));
      })
      .catch(() => {
        if (active) setLink(`${window.location.origin}/?group=${groupId}`);
      })
      .finally(() => {
        if (active) setLoadingLink(false);
      });

    return () => {
      active = false;
    };
  }, [groupId, fetchInviteLink, getInviteExpiry]);

  useEffect(() => {
    setKickingId(null);
    setTransferringId(null);
  }, [groupId]);

  const memberRows = useMemo(() => {
    if (!group) return [];
    const groupExpenses = expenses.filter((e) => e.groupId === group.id);
    const groupSettlements = settlements.filter((s) => s.groupId === group.id);
    const { balances: netMap } = computeGroupBalancesWithKitty(
      group,
      groupExpenses,
      groupSettlements
    );
    const ownerId = group.owner || group.memberIds[0];
    return group.memberIds.map((id) => {
      const person = people.find((p) => p.id === id);
      const balance = netMap[id] ?? 0;
      return {
        id,
        name: person?.name || "Unknown member",
        email: person?.email || "",
        claimed: person?.claimed,
        isOwner: id === ownerId,
        net: balance,
      };
    });
  }, [group, people, expenses, settlements]);

  const currentUserId = currentUser?.id ?? "";
  const ownerId = group ? group.owner || group.memberIds[0] : "";
  const hasWriteAccess = !!(
    groupId &&
    currentUserId &&
    isTokenForUser(tokens[groupId], currentUserId, true)
  );
  const isOwner = !!(currentUserId && ownerId === currentUserId && hasWriteAccess);
  const isDirectGroup = isDirectLedger(group);
  const directFriendName = isDirectGroup
    ? memberRows.find((r) => r.id !== currentUserId)?.name ?? ""
    : "";
  const showSettingsTab = Boolean(group && !isDirectGroup && hasWriteAccess);
  const myNet =
    memberRows.find((r) => r.id === currentUserId)?.net ?? 0;
  const isMyBalanceSettled = Math.abs(myNet) < 0.01;
  const isArchived = Boolean(group?.archivedAt);

  const kittyPoolPaise = useMemo(
    () =>
      group?.kittyEnabled
        ? computeKittyRemainingPaise(expenses.filter((e) => e.groupId === group.id))
        : 0,
    [group, expenses]
  );
  const oldHolderId = group?.kittyHolder || "";
  const nextHolderId = kittyHolderInput || ownerId;
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "the holder";
  const kittyNotice =
    kittyPoolPaise <= 0
      ? null
      : !kittyEnabledInput
        ? `${formatINR(kittyPoolPaise / 100)} left in the kitty will be paid back to contributors through Settle up.`
        : oldHolderId && nextHolderId !== oldHolderId
          ? `${formatINR(kittyPoolPaise / 100)} is currently with ${nameOf(oldHolderId)}. Settle up will ask them to pass it to ${nameOf(nextHolderId)}.`
          : null;

  const handleCopy = async () => {
    if (!link) return;
    const ok = await copyToClipboard(link);
    if (!ok) {
      pushToast("Could not copy invite link automatically", "error");
      return;
    }
    setCopied(true);
    pushToast("Invite link copied", "success");
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!groupId || !groupNameInput.trim() || savingSettings) return;
    setSavingSettings(true);
    try {
      const prevKittyEnabled = Boolean(group?.kittyEnabled);
      const prevKittyHolder = group?.kittyHolder ?? "";
      const nextHolder = kittyHolderInput || ownerId;
      const kittyChanged =
        kittyEnabledInput !== prevKittyEnabled ||
        (kittyEnabledInput && nextHolder !== prevKittyHolder);
      await updateGroup(groupId, {
        name: groupNameInput.trim(),
        category: groupCategoryInput,
        ...(kittyChanged
          ? {
              kittyEnabled: kittyEnabledInput,
              kittyHolder: kittyEnabledInput ? nextHolder : null,
            }
          : {}),
      });
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update group",
        "error"
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!groupId || archiving) return;
    setArchiving(true);
    try {
      await archiveGroup(groupId, !isArchived);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update archive status",
        "error"
      );
    } finally {
      setArchiving(false);
    }
  };

  const handleLeaveGroup = async () => {
    if (!groupId || leaving) return;
    setLeaving(true);
    try {
      await leaveGroup(groupId);
      onClose();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not leave group",
        "error"
      );
    } finally {
      setLeaving(false);
    }
  };

  const handleRotate = async () => {
    if (!groupId) return;
    setRotating(true);
    try {
      const nextUrl = await rotateInviteLink(groupId);
      setLink(nextUrl);
      setLinkExpiresAt(getInviteExpiry(groupId));
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to reset link",
        "error"
      );
    } finally {
      setRotating(false);
    }
  };

  const handleSendInvite = async (targetPersonId: string, targetName: string) => {
    if (!groupId) return;
    setInvitingId(targetPersonId);
    try {
      await sendMemberInvite(groupId, targetPersonId, targetName);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      pushToast(
        status === 409
          ? `${targetName} has already joined. No invite link needed.`
          : err instanceof Error
            ? err.message
            : "Failed to send invite link",
        "error"
      );
    } finally {
      setInvitingId(null);
    }
  };

  const handleKick = async (targetPersonId: string) => {
    if (!groupId) return;
    setKickingId(targetPersonId);
    try {
      await kickMember(groupId, targetPersonId);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not remove member",
        "error"
      );
    } finally {
      setKickingId(null);
    }
  };

  const handleTransferOwnership = async (targetPersonId: string) => {
    if (!groupId) return;
    setTransferringId(targetPersonId);
    try {
      await transferOwnership(groupId, targetPersonId);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not transfer ownership",
        "error"
      );
    } finally {
      setTransferringId(null);
    }
  };

  return (
    <BottomSheet
      isOpen={!!(groupId && group)}
      onClose={onClose}
      title={group?.name ?? ""}
      subtitle="Invite & members"
      maxWidthClass="md:max-w-[780px]"
    >
      {groupId && group && (
        <div className="p-4 sm:p-5 space-y-5">
          {/* Mobile (< 768px) Segmented Control */}
          <div
            role="group"
            aria-label="Share, manage members, or group settings"
            className={`md:hidden grid ${
              showSettingsTab ? "grid-cols-3" : "grid-cols-2"
            } gap-1 p-1 rounded-full bg-light-surface-subtle`}
          >
            <button
              type="button"
              aria-pressed={activeTab === "share"}
              onClick={() => setActiveTab("share")}
              className={`min-h-tap-lg md:min-h-control rounded-full text-label-sm transition-colors duration-150 cursor-pointer ${
                activeTab === "share"
                  ? "bg-obsidian text-on-obsidian"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              Share link
            </button>
            <button
              type="button"
              aria-pressed={activeTab === "members"}
              onClick={() => setActiveTab("members")}
              className={`min-h-tap-lg md:min-h-control rounded-full text-label-sm transition-colors duration-150 cursor-pointer ${
                activeTab === "members"
                  ? "bg-obsidian text-on-obsidian"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              Members ({memberRows.length})
            </button>
            {showSettingsTab && (
              <button
                type="button"
                aria-pressed={activeTab === "settings"}
                onClick={() => setActiveTab("settings")}
                className={`min-h-tap-lg md:min-h-control rounded-full text-label-sm transition-colors duration-150 cursor-pointer ${
                  activeTab === "settings"
                    ? "bg-obsidian text-on-obsidian"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                Settings
              </button>
            )}
          </div>

          {/* Desktop (>= 768px) Invite & members vs Settings Switcher */}
          {showSettingsTab && (
            <div
              role="group"
              aria-label="Group modal sections"
              className="hidden md:inline-grid grid-cols-2 gap-1 p-1 rounded-full bg-light-surface-subtle"
            >
              <button
                type="button"
                aria-pressed={activeTab !== "settings"}
                onClick={() => setActiveTab("share")}
                className={`min-h-tap md:min-h-control-sm px-4 rounded-full text-label-sm font-semibold transition-colors cursor-pointer ${
                  activeTab !== "settings"
                    ? "bg-obsidian text-on-obsidian"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                Invite &amp; members
              </button>
              <button
                type="button"
                aria-pressed={activeTab === "settings"}
                onClick={() => setActiveTab("settings")}
                className={`min-h-tap md:min-h-control-sm px-4 rounded-full text-label-sm font-semibold transition-colors cursor-pointer ${
                  activeTab === "settings"
                    ? "bg-obsidian text-on-obsidian"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                Settings
              </button>
            </div>
          )}

        {activeTab === "settings" && showSettingsTab ? (
          <div className="space-y-4">
            {isOwner ? (
              <>
                <form
                  onSubmit={(e) => void handleSaveSettings(e)}
                  className="bg-light-surface-subtle rounded-xl p-4 space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-group-name"
                      className="block text-label-sm text-light-on-surface-muted"
                    >
                      Group Name
                    </label>
                    <input
                      id="edit-group-name"
                      type="text"
                      required
                      disabled={isArchived || savingSettings}
                      value={groupNameInput}
                      onChange={(e) => setGroupNameInput(e.target.value)}
                      className="min-h-tap w-full px-3.5 rounded-lg bg-light-surface-card border border-warm-stone text-body-md text-light-on-surface focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-60"
                    />
                  </div>

                  <div className="space-y-2">
                    <span className="block text-label-sm text-light-on-surface-muted">
                      Category
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {GROUP_CATEGORIES.map((cat) => {
                        const selected = groupCategoryInput === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            disabled={isArchived || savingSettings}
                            onClick={() => setGroupCategoryInput(cat.id)}
                            aria-pressed={selected}
                            className={`min-h-control px-3.5 rounded-full inline-flex items-center gap-1.5 text-label-sm transition-colors cursor-pointer disabled:opacity-60 ${
                              selected
                                ? "bg-obsidian text-on-obsidian"
                                : "bg-light-surface-card border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle"
                            }`}
                          >
                            <Icon name={cat.icon} size={15} />
                            <span>{cat.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Trip Kitty Pool Toggle & Holder */}
                  <div className="pt-1 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <label
                          htmlFor="enable-trip-kitty"
                          className="block text-body-sm font-semibold text-light-on-surface"
                        >
                          Enable Trip Kitty Pool
                        </label>
                        <p className="text-caption text-light-on-surface-muted">
                          Track a shared cash pool held by one member for group
                          expenses.
                        </p>
                      </div>
                      <button
                        id="enable-trip-kitty"
                        type="button"
                        role="switch"
                        aria-checked={kittyEnabledInput}
                        disabled={isArchived || savingSettings}
                        onClick={() => setKittyEnabledInput((prev) => !prev)}
                        className={`group w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer disabled:opacity-60 ${
                          kittyEnabledInput
                            ? "bg-obsidian justify-end"
                            : "bg-light-on-surface-muted justify-start"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-on-obsidian shadow-sm transition-[width] duration-100 motion-reduce:transition-none group-enabled:group-active:w-6" />
                      </button>
                    </div>

                    {kittyEnabledInput && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="kitty-holder-select"
                          className="block text-label-sm text-light-on-surface-muted"
                        >
                          Kitty holder
                        </label>
                        <SelectDropdown
                          id="kitty-holder-select"
                          ariaLabel="Kitty holder"
                          variant="field"
                          disabled={isArchived || savingSettings}
                          value={kittyHolderInput || ownerId}
                          onChange={setKittyHolderInput}
                          options={memberRows.map((m) => ({
                            value: m.id,
                            label:
                              m.id === currentUserId ? `${m.name} (You)` : m.name,
                          }))}
                        />
                      </div>
                    )}
                    {kittyNotice && (
                      <p role="status" className="text-caption text-light-on-surface-muted">
                        {kittyNotice}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={isArchived || !groupNameInput.trim()}
                      loading={savingSettings}
                      loadingText="Saving..."
                    >
                      Save
                    </Button>
                  </div>
                </form>

                <div className="bg-light-surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h3 className="text-title-md font-semibold text-light-on-surface">
                      {isArchived ? "Restore group" : "Archive group"}
                    </h3>
                    <p className="text-body-sm text-light-on-surface-muted">
                      {isArchived
                        ? "Restore this group to allow new expenses and settlements."
                        : "Archived groups become read-only and tuck away on your dashboard."}
                    </p>
                  </div>

                  <ConfirmAction
                    idleLabel={
                      <>
                        <Icon name="archive" size={14} />
                        <span>{isArchived ? "Unarchive group" : "Archive group"}</span>
                      </>
                    }
                    confirmLabel={isArchived ? "Confirm restore" : "Confirm archive"}
                    cancelLabel="Cancel"
                    variant={isArchived ? "neutral" : "danger"}
                    busy={archiving}
                    busyLabel={isArchived ? "Restoring..." : "Archiving..."}
                    onConfirm={handleToggleArchive}
                  />
                </div>
              </>
            ) : (
              <div className="bg-light-surface-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-title-md font-semibold text-light-on-surface">
                    Leave group
                  </h3>
                  <p className="text-body-sm text-light-on-surface-muted">
                    {isMyBalanceSettled
                      ? "Leave this group and remove it from your workspace."
                      : "Settle your balance in this group before leaving."}
                  </p>
                </div>

                <ConfirmAction
                  idleLabel={
                    <>
                      {!isMyBalanceSettled && <Icon name="lock" size={13} />}
                      <span>Leave group</span>
                    </>
                  }
                  confirmLabel="Confirm leave"
                  cancelLabel="Cancel"
                  variant="danger"
                  disabled={!isMyBalanceSettled}
                  disabledTitle="Settle your balance before leaving"
                  onDisabledClick={() =>
                    pushToast(
                      "Settle your balance before leaving this group.",
                      "error"
                    )
                  }
                  busy={leaving}
                  busyLabel="Leaving..."
                  onConfirm={handleLeaveGroup}
                />
              </div>
            )}
          </div>
        ) : (
        /* Desktop 12-Col Grid / Mobile Tab Panels */
        <div className="md:grid md:grid-cols-12 md:gap-5">
          {/* Left Column (5 cols on md+): Share QR + Invite URL + Reset link */}
          <div
            className={`${
              activeTab === "share" ? "flex" : "hidden md:flex"
            } md:col-span-5 bg-light-surface-subtle rounded-xl p-4 flex-col items-center justify-between gap-4`}
          >
            <div className="w-full flex flex-col items-center gap-3">
              <p className="text-body-sm text-light-on-surface-muted text-center">
                Scan QR or share link to invite friends to{" "}
                <strong className="text-light-on-surface">{group.name}</strong>.
              </p>

              <div
                className="border border-warm-stone rounded-lg p-4 flex items-center justify-center"
                style={{ backgroundColor: QR_BG }}
              >
                {loadingLink || !link ? (
                  <div className="w-[152px] h-[152px] flex items-center justify-center text-body-sm text-light-on-surface-muted">
                    Loading QR...
                  </div>
                ) : (
                  <QRCodeSVG
                    title="QR code to join the group"
                    value={link}
                    size={152}
                    fgColor={QR_FG}
                    bgColor={QR_BG}
                  />
                )}
              </div>
            </div>

            {/* Copyable Invite URL */}
            <div className="w-full flex items-center gap-1.5 bg-light-surface-card border border-warm-stone rounded-full pl-3.5 pr-1.5 py-1.5">
              <input
                type="text"
                readOnly
                value={loadingLink ? "Loading invite link..." : link}
                onClick={(e) => e.currentTarget.select()}
                aria-label="Group invite URL"
                className="flex-1 min-w-0 bg-transparent border-0 p-0 font-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-0"
              />
              <Button
                size="sm"
                variant="primary"
                onClick={() => void handleCopy()}
                disabled={loadingLink || !link}
                className="shrink-0"
              >
                <Icon name={copied ? "check" : "content_copy"} size={14} />
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            </div>

            {linkExpiresAt && formatLinkExpiry(linkExpiresAt) && (
              <p
                data-testid="invite-link-expiry"
                className="text-body-sm text-light-on-surface-muted text-center"
              >
                {formatLinkExpiry(linkExpiresAt)}
              </p>
            )}

            {/* Write-Access-Gated Reset link */}
            {hasWriteAccess && (
              <div className="w-full pt-1 flex flex-col items-center gap-2 text-center">
                <ConfirmAction
                  idleLabel={
                    <>
                      <Icon name="refresh" size={14} />
                      <span>Reset link</span>
                    </>
                  }
                  confirmLabel="Confirm"
                  cancelLabel="Cancel"
                  variant="danger"
                  busy={rotating}
                  busyLabel="Resetting..."
                  onConfirm={handleRotate}
                />
                <p className="text-body-sm text-light-on-surface-muted">
                  Old invite links will stop working immediately.
                </p>
              </div>
            )}
          </div>

          {/* Right Column (7 cols on md+): Members List */}
          <div
            className={`${
              activeTab === "members" ? "flex" : "hidden md:flex"
            } md:col-span-7 flex-col gap-3`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-label-sm text-light-on-surface-muted">
                Members ({memberRows.length})
              </h3>
              {hasWriteAccess && onAddMember && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    if (isDirectGroup) {
                      setConfirmingConversion(true);
                      return;
                    }
                    onClose();
                    onAddMember(groupId);
                  }}
                >
                  <Icon name="person_add" size={14} />
                  <span>{isDirectGroup ? "Add people" : "Add member"}</span>
                </Button>
              )}
            </div>

            {isDirectGroup && confirmingConversion && hasWriteAccess && onAddMember && (
              <div
                role="alertdialog"
                aria-label="Turn this 1:1 into a group"
                className="bg-light-surface-subtle rounded-xl p-3.5 space-y-3"
              >
                <p className="text-body-sm text-light-on-surface">
                  {directLedgerConversionMessage(directFriendName)}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmingConversion(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setConfirmingConversion(false);
                      onClose();
                      onAddMember(groupId);
                    }}
                  >
                    Continue
                  </Button>
                </div>
              </div>
            )}

            <div className="bg-light-surface-subtle rounded-xl divide-y divide-warm-stone max-h-[380px] overflow-y-auto">
              {memberRows.map((m) => {
                const isSelf = m.id === currentUserId;
                const settled = Math.abs(m.net) < 0.01;

                return (
                  <div
                    key={m.id}
                    className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-label-sm ${
                          isSelf
                            ? "bg-obsidian text-on-obsidian"
                            : "bg-light-surface-card border border-warm-stone text-light-on-surface"
                        }`}
                      >
                        {getInitials(m.name)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-title-md text-light-on-surface truncate">
                            {m.name}
                          </span>
                          {isSelf && (
                            <span className="text-body-sm text-light-on-surface-muted">
                              (You)
                            </span>
                          )}
                          {m.isOwner && (
                            <Badge variant="outline" size="sm">
                              Owner
                            </Badge>
                          )}
                        </div>
                        {m.email && (
                          <p className="text-body-sm text-light-on-surface-muted truncate">
                            {m.email}
                          </p>
                        )}
                        <p
                          className={`text-mono-sm mt-0.5 ${
                            settled
                              ? "text-light-success"
                              : m.net > 0
                                ? "text-light-success"
                                : "text-light-error"
                          }`}
                        >
                          {settled ? (
                            "Settled up"
                          ) : m.net > 0 ? (
                            <>
                              Gets back <CurrencyText amount={m.net} />
                            </>
                          ) : (
                            <>
                              Owes <CurrencyText amount={Math.abs(m.net)} />
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {hasWriteAccess && !isSelf && m.claimed !== true && (
                      <button
                        type="button"
                        disabled={invitingId === m.id}
                        aria-label={`Send new invite link to ${m.name}`}
                        onClick={() => void handleSendInvite(m.id, m.name)}
                        className="min-h-tap-lg md:min-h-control px-3 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                      >
                        {invitingId === m.id ? "Sending..." : "Send new invite link"}
                      </button>
                    )}

                    {isOwner && !m.isOwner && !isSelf && (
                      <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                        {onRecoverMember && (
                          <button
                            type="button"
                            disabled={kickingId === m.id || transferringId === m.id}
                            aria-label={`Send access link for ${m.name}`}
                            onClick={() => onRecoverMember(m.id, m.name)}
                            className="min-h-tap-lg md:min-h-control px-3 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            Send link
                          </button>
                        )}

                        <ConfirmAction
                          idleLabel="Make owner"
                          confirmLabel="Confirm owner"
                          cancelLabel="Cancel"
                          variant="neutral"
                          disabled={kickingId === m.id}
                          busy={transferringId === m.id}
                          busyLabel="Transferring..."
                          onConfirm={() => handleTransferOwnership(m.id)}
                        />

                        {!isDirectGroup && (
                        <ConfirmAction
                          idleLabel={
                            <>
                              {!settled && <Icon name="lock" size={13} />}
                              <span>Remove</span>
                            </>
                          }
                          confirmLabel="Confirm"
                          cancelLabel="Cancel"
                          variant="danger"
                          disabled={!settled || transferringId === m.id}
                          disabledTitle="Cannot remove member with unsettled balance"
                          onDisabledClick={() =>
                            pushToast(
                              "Settle this member's balance before removing them.",
                              "error"
                            )
                          }
                          busy={kickingId === m.id}
                          busyLabel="Removing..."
                          onConfirm={() => handleKick(m.id)}
                        />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        )}
        </div>
      )}
    </BottomSheet>
  );
}
