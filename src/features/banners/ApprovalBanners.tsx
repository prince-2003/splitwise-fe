import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getActiveVerifiedToken, useAppStore } from "@/store";
import type { Group, IncomingApprovalRequest } from "@/domain/types";
import { useIncomingApprovalsQuery } from "@/lib/useSplitrData";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { IncomingApprovalCard } from "@/features/banners/IncomingApprovalCard";
import { SHEET_SPRING } from "@/components/motion";

function formatCode(code: string): string {
  const clean = code.replace(/\s+/g, "");
  if (/^\d{6}$/.test(clean)) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return code;
}

export interface ApprovalBannersProps {
  groups: Group[];
  hasTrustedAccountAccess: boolean;
  incomingApprovals?: IncomingApprovalRequest[];
  wsConnected?: boolean;
  hideOutgoing?: boolean;
}

/**
 * Renders both:
 * 1) Outgoing Device Approval Banner (for unverified/waiting/expired/denied/no-device sessions)
 * 2) Incoming Device Approval Banners (Obsidian #121316 trust cards on trusted devices)
 */
export function ApprovalBanners({
  groups,
  hasTrustedAccountAccess,
  incomingApprovals: incomingApprovalsProp,
  wsConnected = false,
  hideOutgoing = false,
}: ApprovalBannersProps) {
  const {
    currentUser,
    tokens,
    activeNav,
    isOnline,
    pendingApprovalRequest,
    approvalStatus,
    dismissOutgoingApproval,
    resendOutgoingApproval,
    logoutUser,
    flushQueue,
  } = useAppStore();

  const [resending, setResending] = useState(false);
  const [discardLeft, setDiscardLeft] = useState(0);

  // Sync first; if items remain, the button turns into an explicit discard confirmation.
  const handleSwitchAccount = async () => {
    if (discardLeft === 0) {
      await flushQueue();
      const left = useAppStore.getState().pendingQueue.length;
      if (left > 0) {
        setDiscardLeft(left);
        return;
      }
    }
    await logoutUser();
  };

  const approvalsQuery = useIncomingApprovalsQuery(
    hasTrustedAccountAccess && incomingApprovalsProp === undefined
  );
  const incomingApprovals = hasTrustedAccountAccess
    ? incomingApprovalsProp ?? approvalsQuery.data ?? []
    : [];

  const verifiedEntry = getActiveVerifiedToken(
    groups,
    tokens,
    currentUser?.id
  );
  const verifiedGroupId = verifiedEntry?.[0] ?? null;

  const showOutgoingBanner =
    !hideOutgoing &&
    (Boolean(pendingApprovalRequest) ||
      approvalStatus === "expired" ||
      approvalStatus === "denied" ||
      (Boolean(currentUser) &&
        groups.length > 0 &&
        !verifiedGroupId &&
        activeNav !== "devices"));

  // Incoming sign-in requests show on every page, the Devices page included.
  const showIncomingBanners =
    hasTrustedAccountAccess && incomingApprovals.length > 0;

  const handleResend = async () => {
    if (resending || !isOnline) return;
    setResending(true);
    try {
      await resendOutgoingApproval();
    } finally {
      setResending(false);
    }
  };

  return (
    <AnimatePresence initial={false}>
      {showOutgoingBanner && (
        <motion.div
          key="outgoing-approval-banner"
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.98 }}
          transition={SHEET_SPRING}
        >
          <Card
            variant="elevated"
            padding="md"
            role="status"
            className="border-warm-stone flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center shrink-0">
                <Icon
                  name="devices"
                  size={18}
                  className="text-light-on-surface"
                />
              </div>

              <div className="min-w-0">
                <p className="text-body-sm text-light-on-surface">
                  {!isOnline ? (
                    <span className="font-medium text-on-amber-tint">
                      You&apos;re offline. Reconnect to finish confirming this
                      device.
                    </span>
                  ) : pendingApprovalRequest ? (
                    <>
                      <span>
                        Enter this code on your other device:{" "}
                      </span>
                      <span className="font-mono font-semibold tracking-wider text-obsidian">
                        {formatCode(pendingApprovalRequest.code)}
                      </span>
                      <span className="ml-2 text-label-sm text-light-on-surface-muted">
                        ({wsConnected ? "Waiting for approval…" : "Checking…"})
                      </span>
                    </>
                  ) : approvalStatus === "expired" ? (
                    <span>
                      Approval code expired. Resend a new code to your other
                      device.
                    </span>
                  ) : approvalStatus === "denied" ? (
                    <span className="font-medium text-light-error">
                      Confirmation was declined on your other device. Try again
                      or switch accounts.
                    </span>
                  ) : approvalStatus === "no_device" ? (
                    <span>
                      Open or paste your group invite link to join and view your
                      groups.
                    </span>
                  ) : (
                    <span>
                      Confirm this device on your other phone or laptop before
                      adding or editing expenses.
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {approvalStatus !== "no_device" && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={resending}
                  loadingText="Sending..."
                  disabled={!isOnline || resending}
                  onClick={() => void handleResend()}
                >
                  Resend
                </Button>
              )}

              <Button
                variant="secondary"
                size="sm"
                disabled={resending}
                onClick={() => void handleSwitchAccount()}
              >
                {discardLeft > 0
                  ? `Discard ${discardLeft} unsynced and switch`
                  : "Switch account"}
              </Button>

              {pendingApprovalRequest && (
                <button
                  type="button"
                  onClick={dismissOutgoingApproval}
                  aria-label="Dismiss approval banner"
                  title="Dismiss"
                  className="min-h-tap-lg min-w-tap-lg md:min-h-control md:min-w-control rounded-full flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer"
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
          </Card>
        </motion.div>
      )}

      {showIncomingBanners &&
        incomingApprovals.map((req) => (
          <motion.div
            key={req._id}
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={SHEET_SPRING}
          >
            <IncomingApprovalCard req={req} />
          </motion.div>
        ))}
    </AnimatePresence>
  );
}
