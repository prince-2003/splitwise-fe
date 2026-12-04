import { useEffect, useMemo, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { computeGroupBalances } from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import { useSplitrData } from "@/hooks/useSplitrData";
import { Badge } from "@/ui/Badge";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon } from "@/ui/Icon";
import { SNAPPY_SPRING } from "@/ui/motion";

export interface GroupShareMembersModalProps {
  groupId: string | null;
  initialTab?: "share" | "members";
  onClose: () => void;
  onAddMember?: (groupId: string) => void;
  onRecoverMember?: (personId: string, name: string) => void;
}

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
    rotateInviteLink,
    kickMember,
    transferOwnership,
    pushToast,
  } = useAppStore();
  const { groups, people, expenses, settlements } = useSplitrData();

  const [activeTab, setActiveTab] = useState<"share" | "members">(initialTab);
  const [link, setLink] = useState("");
  const [loadingLink, setLoadingLink] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [transferringId, setTransferringId] = useState<string | null>(null);

  const group = groups.find((g) => g.id === groupId);

  useEffect(() => {
    if (!groupId) return;
    setActiveTab(initialTab);
  }, [groupId, initialTab]);

  useEffect(() => {
    if (!groupId) {
      setLink("");
      setCopied(false);
      return;
    }
    let active = true;
    setCopied(false);
    setLoadingLink(true);
    fetchInviteLink(groupId)
      .then((url) => {
        if (active) setLink(url);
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
  }, [groupId, fetchInviteLink]);

  useEffect(() => {
    setKickingId(null);
    setTransferringId(null);
  }, [groupId]);

  const memberRows = useMemo(() => {
    if (!group) return [];
    const groupExpenses = expenses.filter((e) => e.groupId === group.id);
    const groupSettlements = settlements.filter((s) => s.groupId === group.id);
    const netMap = computeGroupBalances(
      group.memberIds,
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
        isOwner: id === ownerId,
        net: balance,
      };
    });
  }, [group, people, expenses, settlements]);

  if (!groupId || !group) return null;

  const currentUserId = currentUser?.id ?? "";
  const ownerId = group.owner || group.memberIds[0];
  const hasWriteAccess = !!(
    currentUserId && isTokenForUser(tokens[groupId], currentUserId, true)
  );
  const isOwner = !!(currentUserId && ownerId === currentUserId && hasWriteAccess);

  const handleCopy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    pushToast("Invite link copied", "success");
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleRotate = async () => {
    setRotating(true);
    try {
      const nextUrl = await rotateInviteLink(groupId);
      setLink(nextUrl);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to reset link",
        "error"
      );
    } finally {
      setRotating(false);
    }
  };

  const handleKick = async (targetPersonId: string) => {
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
      title={group.name}
      subtitle="Invite link & member access"
      maxWidthClass="md:max-w-[780px]"
    >
      <div className="p-5 space-y-5 overflow-y-auto">
        {/* Mobile (< 768px) Segmented Control */}
        <LayoutGroup id="share-members-tabs">
          <div
            role="tablist"
            aria-label="Share or manage members"
            className="md:hidden grid grid-cols-2 gap-1 p-1 rounded-full bg-alabaster border border-warm-stone"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "share"}
              onClick={() => setActiveTab("share")}
              className={`relative min-h-[48px] md:min-h-[40px] rounded-full text-label-sm transition-colors cursor-pointer ${
                activeTab === "share"
                  ? "text-on-obsidian"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              {activeTab === "share" && (
                <motion.span
                  layoutId="share-members-pill"
                  transition={SNAPPY_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-obsidian"
                />
              )}
              <span className="relative z-10">Share Link</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "members"}
              onClick={() => setActiveTab("members")}
              className={`relative min-h-[48px] md:min-h-[40px] rounded-full text-label-sm transition-colors cursor-pointer ${
                activeTab === "members"
                  ? "text-on-obsidian"
                  : "text-light-on-surface-muted hover:text-light-on-surface"
              }`}
            >
              {activeTab === "members" && (
                <motion.span
                  layoutId="share-members-pill"
                  transition={SNAPPY_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-obsidian"
                />
              )}
              <span className="relative z-10">
                Members ({memberRows.length})
              </span>
            </button>
          </div>
        </LayoutGroup>

        {/* Desktop 12-Col Grid / Mobile Tab Panels */}
        <div className="md:grid md:grid-cols-12 md:gap-5">
          {/* Left Column (5 cols on md+): Share QR + Invite URL + Reset Link */}
          <div
            className={`${
              activeTab === "share" ? "flex" : "hidden md:flex"
            } md:col-span-5 bg-alabaster border border-warm-stone rounded-xl p-4 flex-col items-center justify-between gap-4`}
          >
            <div className="w-full flex flex-col items-center gap-3">
              <p className="text-body-sm text-light-on-surface-muted text-center">
                Scan QR or share link to invite friends to{" "}
                <strong className="text-light-on-surface">{group.name}</strong>.
              </p>

              <div className="bg-light-surface-card border border-warm-stone rounded-lg p-4 flex items-center justify-center">
                {loadingLink || !link ? (
                  <div className="w-[152px] h-[152px] flex items-center justify-center text-body-sm text-light-on-surface-muted">
                    Loading QR...
                  </div>
                ) : (
                  <QRCodeSVG
                    value={link}
                    size={152}
                    fgColor="#121316"
                    bgColor="#FFFFFF"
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
                className="flex-1 min-w-0 bg-transparent border-0 p-0 tabular-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-0"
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

            {/* Write-Access-Gated Reset Link */}
            {hasWriteAccess && (
              <div className="w-full pt-3 border-t border-warm-stone flex flex-col items-center gap-2 text-center">
                <ConfirmAction
                  idleLabel={
                    <>
                      <Icon name="refresh" size={14} />
                      <span>Reset Link</span>
                    </>
                  }
                  confirmLabel="Confirm"
                  cancelLabel="Cancel"
                  variant="danger"
                  busy={rotating}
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
              <h3 className="text-label-sm uppercase tracking-wider text-light-on-surface-muted">
                Members ({memberRows.length})
              </h3>
              {hasWriteAccess && onAddMember && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    onClose();
                    onAddMember(groupId);
                  }}
                >
                  <Icon name="person_add" size={14} />
                  <span>Add member</span>
                </Button>
              )}
            </div>

            <div className="bg-alabaster border border-warm-stone rounded-xl divide-y divide-warm-stone max-h-[380px] overflow-y-auto">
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

                    {isOwner && !m.isOwner && !isSelf && (
                      <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                        {onRecoverMember && (
                          <button
                            type="button"
                            onClick={() => onRecoverMember(m.id, m.name)}
                            className="min-h-[48px] md:min-h-[40px] px-3 rounded-full bg-light-surface-card border border-warm-stone text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer"
                          >
                            Recover
                          </button>
                        )}

                        <ConfirmAction
                          idleLabel="Make Owner"
                          confirmLabel="Confirm Owner"
                          cancelLabel="Cancel"
                          variant="neutral"
                          busy={transferringId === m.id}
                          onConfirm={() => handleTransferOwnership(m.id)}
                        />

                        <ConfirmAction
                          idleLabel={
                            <>
                              {!settled && <Icon name="lock" size={13} />}
                              <span>Kick</span>
                            </>
                          }
                          confirmLabel="Confirm"
                          cancelLabel="Cancel"
                          variant="danger"
                          disabled={!settled}
                          disabledTitle="Cannot remove member with unsettled balance"
                          onDisabledClick={() =>
                            pushToast(
                              "Settle this member's balance before removing them.",
                              "error"
                            )
                          }
                          busy={kickingId === m.id}
                          onConfirm={() => handleKick(m.id)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
