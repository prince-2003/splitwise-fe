import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getActiveVerifiedToken, useAppStore } from "@/core/store";
import type { Group, IncomingApprovalRequest } from "@/core/types";
import { useIncomingApprovalsQuery } from "@/hooks/useSplitrData";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";
import { SHEET_SPRING } from "@/ui/motion";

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
    respondIncomingApproval,
    logoutUser,
    pushToast,
  } = useAppStore();

  const [resending, setResending] = useState(false);
  const [respondingAction, setRespondingAction] = useState<{
    id: string;
    action: "approve" | "deny";
  } | null>(null);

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

  const handleRespond = async (
    requestId: string,
    action: "approve" | "deny"
  ) => {
    if (respondingAction) return;
    setRespondingAction({ id: requestId, action });
    try {
      await respondIncomingApproval(requestId, action);
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : "Could not process sign-in request",
        "error"
      );
    } finally {
      setRespondingAction((cur) => (cur?.id === requestId ? null : cur));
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
                      You&apos;re offline — reconnect to finish confirming this
                      device.
                    </span>
                  ) : pendingApprovalRequest ? (
                    <>
                      <span>
                        Confirm this device on your phone or laptop · Code:{" "}
                      </span>
                      <span className="tabular-mono font-semibold tracking-wider text-obsidian">
                        {formatCode(pendingApprovalRequest.code)}
                      </span>
                      <span className="ml-2 text-[12px] text-light-on-surface-muted">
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
                onClick={() => void logoutUser()}
              >
                Switch account
              </Button>

              {pendingApprovalRequest && (
                <button
                  type="button"
                  onClick={dismissOutgoingApproval}
                  aria-label="Dismiss approval banner"
                  title="Dismiss"
                  className="min-h-[48px] min-w-[48px] md:min-h-[40px] md:min-w-[40px] rounded-full flex items-center justify-center text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle transition-colors cursor-pointer"
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
          </Card>
        </motion.div>
      )}

      {showIncomingBanners &&
        incomingApprovals.map((req) => {
          const isBusy = respondingAction?.id === req._id;
          const isDenying = isBusy && respondingAction?.action === "deny";
          const isApproving = isBusy && respondingAction?.action === "approve";
          return (
            <motion.div
              key={req._id}
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.98 }}
              transition={SHEET_SPRING}
            >
              <Card
                variant="obsidian"
                padding="md"
                role="alert"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-light-secondary flex items-center justify-center shrink-0">
                    <Icon
                      name="verified_user"
                      size={18}
                      className="text-emerald"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-body-sm text-on-obsidian">
                      Let{" "}
                      <strong className="font-semibold">{req.deviceLabel}</strong>{" "}
                      sign in to your Splitr?
                    </p>
                    <p className="text-body-sm text-warm-stone mt-0.5">
                      Code:{" "}
                      <span className="tabular-mono font-semibold tracking-wider text-on-obsidian">
                        {formatCode(req.code)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={isDenying}
                    loadingText="Denying..."
                    disabled={isBusy}
                    onClick={() => void handleRespond(req._id, "deny")}
                    className="bg-light-secondary text-on-obsidian hover:bg-light-secondary/80"
                  >
                    Deny
                  </Button>

                  <Button
                    variant="emerald"
                    size="sm"
                    loading={isApproving}
                    loadingText="Approving..."
                    disabled={isBusy}
                    onClick={() => void handleRespond(req._id, "approve")}
                  >
                    <Icon name="check" size={15} />
                    <span>Approve</span>
                  </Button>
                </div>
              </Card>
            </motion.div>
          );
        })}
    </AnimatePresence>
  );
}
