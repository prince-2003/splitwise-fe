import { useAppStore } from "@/store";
import { Badge } from "@/components/Badge";
import { ConfirmAction } from "@/components/ConfirmAction";
import { CurrencyText } from "@/components/CurrencyText";
import { Icon } from "@/components/Icon";
import type { MemberActions } from "@/features/groups/share/useMemberActions";
import type { MemberRowData } from "@/features/groups/share/useMemberRows";

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

interface MemberRowProps {
  member: MemberRowData;
  actions: MemberActions;
  currentUserId: string;
  isOwner: boolean;
  isDirectGroup: boolean;
  hasWriteAccess: boolean;
  onRecoverMember?: (personId: string, name: string) => void;
}

/** One member: balance, and what the viewer may do about them. */
export function MemberRow({
  member: m,
  actions,
  currentUserId,
  isOwner,
  isDirectGroup,
  hasWriteAccess,
  onRecoverMember,
}: MemberRowProps) {
  const pushToast = useAppStore((s) => s.pushToast);
  const {
    invitingId,
    kickingId,
    transferringId,
    handleSendInvite,
    handleKick,
    handleTransferOwnership,
  } = actions;
  const isSelf = m.id === currentUserId;
  const settled = Math.abs(m.net) < 0.01;

  return (
    <div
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
}
