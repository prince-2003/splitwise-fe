import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { copyToClipboard } from "@/lib/clipboard";
import { useAppStore } from "@/store";
import { Badge } from "@/components/Badge";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { QR_BG, QR_FG } from "@/components/qrColors";

export interface RecoverMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  memberName?: string;
  url: string;
  loading?: boolean;
  error?: string;
}

export function RecoverMemberModal({
  isOpen,
  onClose,
  memberName,
  url,
  loading = false,
  error,
}: RecoverMemberModalProps) {
  const { pushToast } = useAppStore();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
    }
  }, [isOpen, url]);

  const handleCopy = async () => {
    if (!url) return;
    const ok = await copyToClipboard(url);
    if (!ok) {
      pushToast("Could not copy access link", "error");
      return;
    }
    setCopied(true);
    pushToast("Access link copied", "success");
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={memberName ? `Restore access for ${memberName}` : "Restore member access"}
      subtitle={
        memberName
          ? `One-time sign-in link for ${memberName}`
          : "One-time sign-in link"
      }
      maxWidthClass="md:max-w-[460px]"
    >
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex justify-center">
          <Badge variant="amber" dot>
            Expires in 15 minutes
          </Badge>
        </div>

        <p className="text-body-sm text-light-on-surface-muted text-center">
          Ask{" "}
          <strong className="text-light-on-surface">
            {memberName || "this member"}
          </strong>{" "}
          to scan this QR code or open the link below on their new phone or
          browser. They then enter a code we send to their email, so they need
          access to it. The link can only be used once.
        </p>

        <div className="bg-light-surface-subtle rounded-xl p-5 flex flex-col items-center gap-4">
          <div
            className="border border-warm-stone rounded-lg p-4 flex items-center justify-center"
            style={{ backgroundColor: QR_BG }}
          >
            {loading ? (
              <div className="w-[152px] h-[152px] flex items-center justify-center text-body-sm text-light-on-surface-muted">
                Generating QR...
              </div>
            ) : url ? (
              <QRCodeSVG
                title="QR code to recover this member"
                value={url}
                size={152}
                fgColor={QR_FG}
                bgColor={QR_BG}
                className="splitr-qr-reveal"
              />
            ) : (
              <div className="w-[152px] h-[152px] flex items-center justify-center text-body-sm text-light-on-surface-muted text-center">
                Link unavailable
              </div>
            )}
          </div>

          <div className="w-full flex items-center gap-1.5 bg-light-surface-card border border-warm-stone rounded-full pl-3.5 pr-1.5 py-1.5">
            <input
              type="text"
              readOnly
              value={loading ? "Generating sign-in link..." : url}
              onClick={(e) => e.currentTarget.select()}
              aria-label="Sign-in link URL"
              className="flex-1 min-w-0 bg-transparent border-0 p-0 font-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-0"
            />
            <Button
              size="sm"
              variant="primary"
              onClick={() => void handleCopy()}
              disabled={loading || !url}
              className="shrink-0"
            >
              <Icon name={copied ? "check" : "content_copy"} size={14} />
              <span>{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {error}
          </p>
        )}

        <div className="flex justify-end pt-2 border-t border-warm-stone">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
