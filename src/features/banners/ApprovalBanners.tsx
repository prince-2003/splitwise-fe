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

function normalizeCode(code: string): string {
  return code.replace(/\D+/g, "");
}

function formatRequestedAt(createdAt: string): string {
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return "";
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  return mins < 1 ? " just now" : ` ${mins} min ago`;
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
  const [typedCodes, setTypedCodes] = useState<Record<string, string>>({});
  const [codeErrors, setCodeErrors] = useState<Record<string, string>>({});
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
    // Approval grants full account access: the code shown on the requesting
    // device must be typed here and is verified by the server, so a blind tap
    // on an attacker's request (they only need the victim's email) can't
    // approve it. The server never sends the code to this device.
    const typed = normalizeCode(typedCodes[requestId] ?? "");
    if (action === "approve" && typed.length !== 6) return;
    setRespondingAction({ id: requestId, action });
    setCodeErrors((cur) => {
      if (!(requestId in cur)) return cur;
      const next = { ...cur };
      delete next[requestId];
      return next;
    });
    try {
      await respondIncomingApproval(
        requestId,
        action,
        action === "approve" ? typed : undefined
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not process sign-in request";
      if (action === "approve") {
        setCodeErrors((cur) => ({ ...cur, [requestId]: message }));
      } else {
        pushToast(message, "error");
      }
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
                        Enter this code on your other device:{" "}
                      </span>
                      <span className="tabular-mono font-semibold tracking-wider text-obsidian">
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
          const typed = normalizeCode(typedCodes[req._id] ?? "");
          const codeTyped = typed.length === 6;
          const codeError = codeErrors[req._id];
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
                      A device calling itself{" "}
                      <strong className="font-semibold">{req.deviceLabel}</strong>{" "}
                      wants to sign in to your Splitr
                      {formatRequestedAt(req.createdAt)}.
                    </p>
                    <p className="text-body-sm text-warm-stone mt-0.5">
                      Only approve if you started this yourself. Type the code
                      shown on that device:
                    </p>
                    <label
                      htmlFor={`approval-code-${req._id}`}
                      className="sr-only"
                    >
                      6-digit code shown on the new device
                    </label>
                    <input
                      id={`approval-code-${req._id}`}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="123456"
                      value={typedCodes[req._id] ?? ""}
                      onChange={(e) => {
                        const next = normalizeCode(e.target.value).slice(0, 6);
                        setTypedCodes((cur) => ({ ...cur, [req._id]: next }));
                        setCodeErrors((cur) => {
                          if (!(req._id in cur)) return cur;
                          const rest = { ...cur };
                          delete rest[req._id];
                          return rest;
                        });
                      }}
                      disabled={isBusy}
                      aria-invalid={Boolean(codeError)}
                      aria-describedby={
                        codeError ? `approval-code-err-${req._id}` : undefined
                      }
                      className="mt-2 w-36 min-h-[44px] rounded-lg bg-light-secondary border border-warm-stone/40 px-3 text-[16px] tabular-mono tracking-wider text-on-obsidian placeholder:text-warm-stone/60 focus:outline-none focus:ring-2 focus:ring-emerald"
                    />
                    {codeError && (
                      <p
                        id={`approval-code-err-${req._id}`}
                        aria-live="polite"
                        className="text-body-sm text-coral-tint mt-1"
                      >
                        {codeError} If you didn&apos;t request this, tap Deny.
                      </p>
                    )}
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
                    disabled={isBusy || !codeTyped}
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
