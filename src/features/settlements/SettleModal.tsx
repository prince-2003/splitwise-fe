import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { copyToClipboard } from "@/lib/clipboard";
import { formatINR } from "@/domain/ledger/format";
import { haptic } from "@/components/haptics";
import {
  clearDraft,
  readDraft,
  STORAGE_KEYS,
  writeDraft,
} from "@/lib/storageConstants";
import { useAppStore } from "@/store";
import { SW_APPLYING_EVENT } from "@/lib/swUpdate";
import type { DebtEdge } from "@/domain/types";
import { useSharedSplitrData } from "@/lib/useSplitrData";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { SettleBurst } from "@/features/settlements/SettleBurst";
import { Icon } from "@/components/Icon";
import { EASE_TACTILE } from "@/components/motion";
import { QR_BG, QR_FG } from "@/components/qrColors";

export interface SettleDraft {
  userId: string;
  groupId: string;
  fromId: string;
  toId: string;
  maxAmount: number;
  amountStr: string;
  note: string;
  updatedAt: number;
}

export interface SettleModalProps {
  target: { edge: DebtEdge; groupId: string } | null;
  onClose: () => void;
}

const NOTE_CHIPS = ["Settled via GPay", "UPI", "Cash"] as const;

export function SettleModal({ target, onClose }: SettleModalProps) {
  const { currentUser, recordSettlement, pushToast } = useAppStore();
  const { people, groups } = useSharedSplitrData();

  const [note, setNote] = useState("");
  const [customAmt, setCustomAmt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [settledSuccess, setSettledSuccess] = useState(false);
  /** Outcome of the last submit: payer-recorded payments wait for the receiver. */
  const [resultStatus, setResultStatus] = useState<
    "pending" | "confirmed" | "queued" | null
  >(null);
  const [error, setError] = useState("");
  const [copiedField, setCopiedField] = useState<"upi" | "amount" | null>(null);
  const [mobileQrOpen, setMobileQrOpen] = useState(false);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const closingOrSavedRef = useRef(false);
  const latestDraftRef = useRef<SettleDraft | null>(null);

  const edge = target?.edge;
  const groupId = target?.groupId ?? "";
  const currentUserId = currentUser?.id ?? "";
  const sessionKey = target
    ? `${target.groupId}:${target.edge.from}:${target.edge.to}`
    : null;

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (!target || !sessionKey) {
      latestDraftRef.current = null;
      setHydratedKey(null);
      return;
    }
    closingOrSavedRef.current = false;
    const draft = currentUserId
      ? readDraft<SettleDraft>(STORAGE_KEYS.DRAFT_SETTLE, currentUserId)
      : null;
    const matches =
      !!draft &&
      draft.groupId === target.groupId &&
      draft.fromId === target.edge.from &&
      draft.toId === target.edge.to;

    setNote(matches && draft ? draft.note : "");
    setCustomAmt(matches && draft ? draft.amountStr : String(target.edge.amount));
    setError("");
    setSubmitting(false);
    setSettledSuccess(false);
    setResultStatus(null);
    setCopiedField(null);
    setMobileQrOpen(false);
    setHydratedKey(sessionKey);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [target, sessionKey, currentUserId]);

  const isHydrated =
    !!target && !!currentUserId && !!sessionKey && hydratedKey === sessionKey;

  latestDraftRef.current =
    isHydrated && target && !closingOrSavedRef.current
      ? {
          userId: currentUserId,
          groupId: target.groupId,
          fromId: target.edge.from,
          toId: target.edge.to,
          maxAmount: target.edge.amount,
          amountStr: customAmt,
          note,
          updatedAt: Date.now(),
        }
      : null;

  useEffect(() => {
    if (!isHydrated || closingOrSavedRef.current || !latestDraftRef.current) {
      return;
    }
    const snapshot: SettleDraft = {
      ...latestDraftRef.current,
      updatedAt: Date.now(),
    };
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      if (!closingOrSavedRef.current) {
        writeDraft(STORAGE_KEYS.DRAFT_SETTLE, snapshot);
      }
    }, 150);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [isHydrated, currentUserId, target, customAmt, note]);

  useEffect(() => {
    if (!target) return;
    const flushDraft = () => {
      if (closingOrSavedRef.current || !latestDraftRef.current) return;
      writeDraft(STORAGE_KEYS.DRAFT_SETTLE, {
        ...latestDraftRef.current,
        updatedAt: Date.now(),
      });
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener(SW_APPLYING_EVENT, flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener(SW_APPLYING_EVENT, flushDraft);
    };
  }, [target]);

  const cancelAndClearDraft = useCallback(() => {
    closingOrSavedRef.current = true;
    latestDraftRef.current = null;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    clearDraft(STORAGE_KEYS.DRAFT_SETTLE);
  }, []);

  const handleClose = useCallback(() => {
    cancelAndClearDraft();
    onClose();
  }, [cancelAndClearDraft, onClose]);
  const fromPerson = edge ? people.find((p) => p.id === edge.from) : undefined;
  const toPerson = edge ? people.find((p) => p.id === edge.to) : undefined;
  const group = groupId ? groups.find((g) => g.id === groupId) : undefined;

  const fromLabel =
    edge?.from === currentUserId
      ? "You"
      : fromPerson?.name.split(" ")[0] || "Member";
  const toLabel =
    edge?.to === currentUserId
      ? "You"
      : toPerson?.name.split(" ")[0] || "Member";

  // The receiver recording money they got: confirmed immediately, nobody else to confirm.
  const receiverMode =
    !!edge && edge.to === currentUserId && edge.from !== currentUserId;
  const counterpartyFirstName = receiverMode
    ? fromPerson?.name.split(" ")[0] || "Member"
    : toPerson?.name.split(" ")[0] || "Member";

  // A deleted account can never confirm a payment, so it would wait forever.
  const payeeDeleted = !receiverMode && Boolean(toPerson?.deleted);
  const amt = parseFloat(customAmt) || 0;
  const maxAmount = edge?.amount ?? 0;
  const recipientUpiId =
    edge && edge.to !== currentUserId ? toPerson?.upiId?.trim() || null : null;

  const formattedCopyAmount =
    amt > 0
      ? Math.round(amt * 100) % 100 === 0
        ? String(Math.round(amt))
        : amt.toFixed(2)
      : "";

  const upiQrPayload =
    recipientUpiId && amt > 0 && toPerson
      ? // URLSearchParams writes spaces as "+", which some UPI apps show as-is.
        `upi://pay?${new URLSearchParams({
          pa: recipientUpiId,
          pn: toPerson.name,
          am: amt.toFixed(2),
          cu: "INR",
          ...(note.trim() ? { tn: note.trim() } : {}),
        }).toString().replace(/\+/g, "%20")}`
      : null;

  const handleCopyUpi = async () => {
    if (!recipientUpiId) return;
    const ok = await copyToClipboard(recipientUpiId);
    if (!ok) {
      pushToast("Could not copy UPI ID", "error");
      return;
    }
    setCopiedField("upi");
    pushToast("UPI ID copied", "success");
    window.setTimeout(() => setCopiedField((c) => (c === "upi" ? null : c)), 2000);
  };

  const handleCopyAmount = async () => {
    if (!formattedCopyAmount) return;
    const ok = await copyToClipboard(formattedCopyAmount);
    if (!ok) {
      pushToast("Could not copy amount", "error");
      return;
    }
    setCopiedField("amount");
    pushToast(`Copied ${formatINR(amt)}`, "success");
    window.setTimeout(
      () => setCopiedField((c) => (c === "amount" ? null : c)),
      2000
    );
  };

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!target || submitting || settledSuccess) return;
    setError("");
    if (amt <= 0) {
      setError("Amount must be greater than ₹0.");
      haptic("error");
      return;
    }
    if (maxAmount > 0 && Math.round(amt * 100) > Math.round(maxAmount * 100)) {
      setError(`Amount cannot exceed ${formatINR(maxAmount)}.`);
      haptic("error");
      return;
    }
    setSubmitting(true);
    try {
      const outcome = await recordSettlement({
        groupId: target.groupId,
        from: target.edge.from,
        to: target.edge.to,
        amount: Math.round(amt * 100) / 100,
        note: note.trim() || undefined,
        counterpartyName: counterpartyFirstName,
      });
      const status =
        outcome === "confirmed" || outcome === "queued" || outcome === "pending"
          ? outcome
          : receiverMode
            ? "confirmed"
            : "pending";
      cancelAndClearDraft();
      setNote("");
      setCustomAmt("");
      setResultStatus(status);
      setSettledSuccess(true);
      haptic("success");
      // Give the payer a moment to read that the receiver still has to confirm.
      closeTimerRef.current = window.setTimeout(
        () => {
          closeTimerRef.current = null;
          onClose();
        },
        status === "confirmed" ? 750 : 1600
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record settlement."
      );
      haptic("error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={!!target}
      onClose={handleClose}
      title={receiverMode ? "Record payment received" : "Settle up"}
      maxWidthClass="md:max-w-[460px]"
    >
      {target && edge && (
        <form
          onSubmit={(e) => void handleConfirm(e)}
          className="p-4 sm:p-5 space-y-4"
        >
          {/* Who pays whom */}
          <p className="text-title-md text-light-on-surface">
            <span className="font-semibold">{fromLabel}</span>
            <span aria-hidden="true" className="text-light-on-surface-muted">
              {" → "}
            </span>
            <span className="sr-only"> to </span>
            <span className="font-semibold">{toLabel}</span>
            {group?.name && (
              <span className="text-body-sm text-light-on-surface-muted">
                {" · "}
                {group.name}
              </span>
            )}
          </p>

        {/* Editable Tabular Monospace Amount Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="settlement-amount"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Amount (INR)
            <span className="text-light-error ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <label className="flex items-center bg-alabaster border border-light-outline-input rounded-xl px-4 py-3 focus-within:border-obsidian focus-within:ring-1 focus-within:ring-obsidian">
            <span
              aria-hidden="true"
              className="text-mono-xl text-light-on-surface-muted mr-2 select-none"
            >
              ₹
            </span>
            <input
              id="settlement-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              aria-required="true"
              inputMode="decimal"
              autoFocus
              onWheel={(e) => e.currentTarget.blur()}
              value={customAmt}
              onChange={(e) => setCustomAmt(e.target.value)}
              placeholder="0.00"
              className="w-full bg-transparent border-0 p-0 text-mono-xl text-light-on-surface placeholder:text-light-on-surface-muted/50 focus:outline-none focus:ring-0"
            />
          </label>
          {maxAmount > 0 && (
            <p className="text-body-sm text-light-on-surface-muted">
              Up to{" "}
              <span>{formatINR(maxAmount)}</span>
              {" "}· partial payments are fine
            </p>
          )}
        </div>

        {/* UPI Payment Assist */}
        {recipientUpiId && (
          <div className="bg-light-surface-subtle rounded-xl p-3.5 space-y-3">
            <div className="min-w-0">
              <span className="block text-label-sm text-light-on-surface-muted">
                Pay {toLabel} by UPI
              </span>
              <p className="font-mono text-mono-sm font-semibold text-light-on-surface truncate mt-0.5">
                {recipientUpiId}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyUpi()}
                className={`flex-1 gap-1.5 ${copiedField === "upi" ? "splitr-upi-pulse" : ""}`}
              >
                <Icon
                  name={copiedField === "upi" ? "check" : "content_copy"}
                  size={14}
                />
                <span>
                  {copiedField === "upi" ? "UPI ID copied" : "Copy UPI ID"}
                </span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={amt <= 0}
                onClick={() => void handleCopyAmount()}
                className="flex-1 gap-1.5"
              >
                <Icon
                  name={copiedField === "amount" ? "check" : "content_copy"}
                  size={14}
                />
                <span>
                  {copiedField === "amount"
                    ? "Amount copied"
                    : `Copy ${formatINR(amt > 0 ? amt : 0)}`}
                </span>
              </Button>
            </div>

            {upiQrPayload && (
              <>
                <div className="hidden md:flex flex-col items-center gap-2 pt-2 border-t border-warm-stone">
                  <div
                    className="border border-warm-stone rounded-lg p-2.5"
                    style={{ backgroundColor: QR_BG }}
                  >
                    <QRCodeSVG
                      title="UPI payment QR code"
                      value={upiQrPayload}
                      size={128}
                      fgColor={QR_FG}
                      bgColor={QR_BG}
                    />
                  </div>
                  <p className="text-caption text-light-on-surface-muted text-center">
                    Scan with any UPI app on your phone
                  </p>
                </div>

                <div className="md:hidden pt-1">
                  <button
                    type="button"
                    aria-expanded={mobileQrOpen}
                    onClick={() => setMobileQrOpen((prev) => !prev)}
                    className="min-h-tap inline-flex items-center gap-1.5 text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface cursor-pointer"
                  >
                    <Icon name="qr_code_2" size={15} />
                    <span>{mobileQrOpen ? "Hide QR" : "Show QR"}</span>
                  </button>

                  {mobileQrOpen && (
                    <div className="mt-2.5 flex flex-col items-center gap-2 pt-2.5 border-t border-warm-stone">
                      <div
                        className="border border-warm-stone rounded-lg p-2.5"
                        style={{ backgroundColor: QR_BG }}
                      >
                        <QRCodeSVG
                          title="UPI payment QR code"
                          value={upiQrPayload}
                          size={128}
                          fgColor={QR_FG}
                          bgColor={QR_BG}
                        />
                      </div>
                      <p className="text-label-sm text-light-on-surface-muted text-center">
                        QR screenshots are capped at ₹2,000 in UPI apps.
                        Copy the UPI ID for more.
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Payment Note + Suggestion Chips */}
        <div className="space-y-2">
          <label
            htmlFor="settlement-note"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Payment note (optional)
          </label>
          <input
            id="settlement-note"
            type="text"
            maxLength={50}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="UPI ref or a note"
            className="min-h-tap-lg w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar">
            {NOTE_CHIPS.map((chip) => {
              const selected = note.trim() === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setNote(selected ? "" : chip)}
                  className={`min-h-tap md:min-h-control-sm px-3 rounded-full text-label-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                    selected
                      ? "bg-obsidian text-on-obsidian"
                      : "bg-light-surface-subtle text-light-on-surface-muted hover:text-light-on-surface"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>

        {!settledSuccess && (
          <p className="text-body-sm text-light-on-surface-muted">
            {receiverMode
              ? "Balances update right away."
              : `${counterpartyFirstName} will be asked to confirm.`}
          </p>
        )}

        {settledSuccess && resultStatus && resultStatus !== "confirmed" && (
          <p
            role="status"
            className="text-body-sm text-on-amber-tint bg-amber-tint px-3.5 py-2.5 rounded-xl"
          >
            {resultStatus === "queued"
              ? `Saved offline. It will be sent to ${counterpartyFirstName} for confirmation when you're back online.`
              : `Payment recorded. Waiting for ${counterpartyFirstName} to confirm.`}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {error}
          </p>
        )}

        {payeeDeleted && (
          <p className="text-label-sm text-light-on-surface-muted">
            This person deleted their account, so they can&apos;t confirm a payment.
          </p>
        )}

        {/* Full-Width Primary CTA */}
        <div className="relative">
          {settledSuccess && resultStatus === "confirmed" && <SettleBurst />}
        <Button
          type="submit"
          disabled={payeeDeleted}
          variant={settledSuccess ? "emerald" : "primary"}
          loading={submitting && !settledSuccess}
          loadingText="Recording..."
          aria-disabled={settledSuccess || undefined}
          className={`w-full ${settledSuccess ? "pointer-events-none" : ""}`.trim()}
        >
          {settledSuccess ? (
            <>
              <motion.svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <motion.path
                  d="M5 13l4 4L19 7"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.32, ease: EASE_TACTILE }}
                />
              </motion.svg>
              <span>
                {resultStatus === "confirmed" ? "Settled!" : "Sent for confirmation"}
              </span>
            </>
          ) : (
            <>
              <span>{receiverMode ? "Record payment received" : "I've paid"}</span>
            </>
          )}
        </Button>
        </div>
        </form>
      )}
    </BottomSheet>
  );
}
