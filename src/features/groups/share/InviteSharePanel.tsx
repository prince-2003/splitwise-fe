import { QRCodeSVG } from "qrcode.react";
import { formatLinkExpiry } from "@/domain/inviteExpiry";
import { Button } from "@/components/Button";
import { ConfirmAction } from "@/components/ConfirmAction";
import { Icon } from "@/components/Icon";
import { QR_BG, QR_FG } from "@/components/qrColors";
import type { useInviteLink } from "@/features/groups/share/useInviteLink";

interface InviteSharePanelProps {
  invite: ReturnType<typeof useInviteLink>;
  groupName: string;
  visibleOnMobile: boolean;
  hasWriteAccess: boolean;
}

/** QR code, invite link and reset. */
export function InviteSharePanel({
  invite,
  groupName,
  visibleOnMobile,
  hasWriteAccess,
}: InviteSharePanelProps) {
  const {
    link,
    linkExpiresAt,
    loadingLink,
    rotating,
    copied,
    handleCopy,
    handleRotate,
  } = invite;

  return (
    <div
      className={`${
        visibleOnMobile ? "flex" : "hidden md:flex"
      } md:col-span-5 bg-light-surface-subtle rounded-xl p-4 flex-col items-center justify-between gap-4`}
    >
      <div className="w-full flex flex-col items-center gap-3">
        <p className="text-body-sm text-light-on-surface-muted text-center">
          Scan QR or share link to invite friends to{" "}
          <strong className="text-light-on-surface">{groupName}</strong>.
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
              className="splitr-qr-reveal"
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
  );
}
