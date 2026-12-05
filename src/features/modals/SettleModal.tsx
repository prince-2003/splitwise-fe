import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { formatINR } from "@/core/ledger";
import { useAppStore } from "@/core/store";
import type { DebtEdge } from "@/core/types";
import { useSplitrData } from "@/hooks/useSplitrData";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { EASE_TACTILE } from "@/ui/motion";

export interface SettleModalProps {
  target: { edge: DebtEdge; groupId: string } | null;
  onClose: () => void;
}

const NOTE_CHIPS = ["Settled via GPay", "UPI", "Cash"] as const;

function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function SettleModal({ target, onClose }: SettleModalProps) {
  const { currentUser, recordSettlement } = useAppStore();
  const { people, groups } = useSplitrData();

  const [note, setNote] = useState("");
  const [customAmt, setCustomAmt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [settledSuccess, setSettledSuccess] = useState(false);
  const [error, setError] = useState("");
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setNote("");
    setCustomAmt(target ? String(target.edge.amount) : "");
    setError("");
    setSubmitting(false);
    setSettledSuccess(false);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [target]);

  const edge = target?.edge;
  const groupId = target?.groupId ?? "";
  const currentUserId = currentUser?.id ?? "";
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

  const amt = parseFloat(customAmt) || 0;
  const maxAmount = edge?.amount ?? 0;

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!target || submitting || settledSuccess) return;
    setError("");
    if (amt <= 0) {
      setError("Amount must be greater than ₹0.");
      return;
    }
    setSubmitting(true);
    try {
      await recordSettlement({
        groupId: target.groupId,
        from: target.edge.from,
        to: target.edge.to,
        amount: Math.round(amt * 100) / 100,
        note: note.trim() || undefined,
      });
      setNote("");
      setCustomAmt("");
      setSettledSuccess(true);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
      }, 380);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record settlement."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={!!target}
      onClose={onClose}
      title="Record settlement"
      maxWidthClass="md:max-w-[460px]"
    >
      {target && edge && (
        <form
          onSubmit={(e) => void handleConfirm(e)}
          className="p-4 sm:p-5 space-y-5"
        >
          {/* Visual Transfer Header Card */}
          <div className="bg-alabaster border border-warm-stone rounded-xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-obsidian text-on-obsidian flex items-center justify-center shrink-0">
                <span className="text-label-sm">
                  {edge.from === currentUserId ? "You" : getInitials(fromPerson?.name)}
                </span>
              </div>
              <Icon
                name="arrow_forward"
                size={16}
                className="text-light-on-surface-muted"
              />
              <div className="w-8 h-8 rounded-full bg-light-surface-card border border-warm-stone flex items-center justify-center shrink-0">
                <span className="text-label-sm text-light-on-surface">
                  {edge.to === currentUserId ? "You" : getInitials(toPerson?.name)}
                </span>
              </div>
              <span className="text-title-md text-light-on-surface truncate ml-1">
                {fromLabel} → {toLabel}
              </span>
            </div>

            {group?.name && (
              <span className="px-3 py-1 rounded-full bg-light-surface-card border border-warm-stone text-label-sm text-light-on-surface-muted whitespace-nowrap shrink-0 max-w-full sm:max-w-[140px] truncate">
                {group.name}
              </span>
            )}
          </div>

        {/* Editable Tabular Monospace Amount Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="settlement-amount"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Amount (INR)
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <div className="flex items-center bg-alabaster border border-warm-stone rounded-xl px-4 py-3 focus-within:border-obsidian focus-within:ring-1 focus-within:ring-obsidian">
            <span
              aria-hidden="true"
              className="tabular-mono text-mono-xl text-light-on-surface-muted mr-2 select-none"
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
              className="w-full bg-transparent border-0 p-0 tabular-mono text-mono-xl text-light-on-surface placeholder:text-light-on-surface-muted/50 focus:outline-none focus:ring-0"
            />
          </div>
          {maxAmount > 0 && (
            <p className="text-body-sm text-light-on-surface-muted">
              Partial payments supported • Max{" "}
              <span className="tabular-mono text-mono-sm">
                {formatINR(maxAmount)}
              </span>
            </p>
          )}
        </div>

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
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add UPI ref or note..."
            className="min-h-[48px] w-full rounded-lg bg-alabaster border border-warm-stone px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {NOTE_CHIPS.map((chip) => {
              const selected = note.trim() === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setNote(selected ? "" : chip)}
                  className={`min-h-[48px] md:min-h-[40px] px-3.5 rounded-full text-label-sm transition-colors cursor-pointer ${
                    selected
                      ? "bg-obsidian text-on-obsidian"
                      : "bg-alabaster border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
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

        {/* Full-Width Primary CTA */}
        <Button
          type="submit"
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
              <span>Settled!</span>
            </>
          ) : (
            <>
              <Icon name="check_circle" size={20} filled className="text-emerald" />
              <span>Mark as Settled</span>
            </>
          )}
        </Button>
        </form>
      )}
    </BottomSheet>
  );
}
