import { useState } from "react";
import { settlementStatusOf } from "@/core/ledger";
import { isTokenForUser, useAppStore } from "@/core/store";
import type { Group, Person, Settlement } from "@/core/types";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { CurrencyText } from "@/ui/CurrencyText";
import { Icon } from "@/ui/Icon";

/** Status chip for any non-confirmed settlement (confirmed renders nothing). */
export function SettlementStatusBadge({ settlement }: { settlement: Settlement }) {
  const status = settlementStatusOf(settlement);
  if (status === "pending") {
    return (
      <Badge variant="amber" size="sm" dot>
        Pending confirmation
      </Badge>
    );
  }
  if (status === "rejected") {
    return (
      <Badge variant="coral" size="sm">
        Rejected
      </Badge>
    );
  }
  if (status === "cancelled") {
    return (
      <Badge variant="neutral" size="sm">
        Cancelled
      </Badge>
    );
  }
  if (status === "voided") {
    return (
      <Badge variant="neutral" size="sm">
        Voided
      </Badge>
    );
  }
  return null;
}

export interface PendingSettlementActionsProps {
  settlement: Settlement;
  /** Display name of the other party, for accessible labels. */
  counterpartyName?: string;
  archived?: boolean;
}

/**
 * Confirm / Reject for the receiver, Cancel for the payer. Renders nothing when the
 * settlement isn't pending, hasn't synced yet, or the viewer can't write to the group.
 */
export function PendingSettlementActions({
  settlement,
  counterpartyName,
  archived = false,
}: PendingSettlementActionsProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  const tokens = useAppStore((s) => s.tokens);
  const confirmSettlement = useAppStore((s) => s.confirmSettlement);
  const rejectSettlement = useAppStore((s) => s.rejectSettlement);
  const cancelSettlement = useAppStore((s) => s.cancelSettlement);
  const [busy, setBusy] = useState<"confirm" | "reject" | "cancel" | null>(null);

  if (settlementStatusOf(settlement) !== "pending") return null;
  if (settlement.id.startsWith("offline_")) return null;
  if (archived || !currentUserId) return null;
  if (!isTokenForUser(tokens[settlement.groupId], currentUserId, true)) return null;

  const isReceiver = settlement.to === currentUserId;
  const isPayer = settlement.from === currentUserId;
  if (!isReceiver && !isPayer) return null;

  const run = async (action: "confirm" | "reject" | "cancel") => {
    setBusy(action);
    try {
      if (action === "confirm") {
        await confirmSettlement(settlement.groupId, settlement.id);
      } else if (action === "reject") {
        await rejectSettlement(settlement.groupId, settlement.id);
      } else {
        await cancelSettlement(settlement.groupId, settlement.id);
      }
    } finally {
      setBusy(null);
    }
  };

  const who = counterpartyName ? ` from ${counterpartyName}` : "";

  if (isReceiver) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="emerald"
          size="sm"
          loading={busy === "confirm"}
          loadingText="Confirming..."
          disabled={busy !== null}
          onClick={() => void run("confirm")}
          aria-label={`Confirm payment${who}`}
          className="!min-h-[44px] md:!min-h-[36px] !px-3"
        >
          <Icon name="check" size={14} />
          <span>Confirm</span>
        </Button>
        <ConfirmAction
          idleLabel={
            <>
              <Icon name="close" size={13} />
              <span>Reject</span>
            </>
          }
          confirmLabel="Yes, reject"
          cancelLabel="Keep"
          variant="danger"
          busy={busy === "reject"}
          busyLabel="Rejecting..."
          disabled={busy !== null && busy !== "reject"}
          ariaLabel={`Reject payment${who}`}
          onConfirm={() => run("reject")}
        />
      </div>
    );
  }

  return (
    <ConfirmAction
      idleLabel={
        <>
          <Icon name="close" size={13} />
          <span>Cancel</span>
        </>
      }
      confirmLabel="Cancel payment"
      cancelLabel="Keep"
      variant="neutral"
      busy={busy === "cancel"}
      busyLabel="Cancelling..."
      ariaLabel={`Cancel pending payment${counterpartyName ? ` to ${counterpartyName}` : ""}`}
      onConfirm={() => run("cancel")}
    />
  );
}

export interface PendingSettlementsListProps {
  settlements: Settlement[];
  people: Person[];
  groups: Group[];
  /** Only show settlements in these groups (defaults to all given). */
  groupIds?: Set<string>;
  /** Only show settlements between the current user and this person. */
  withPersonId?: string;
  showGroupName?: boolean;
  className?: string;
}

/**
 * Pending settlements that involve the current user, with Confirm/Reject (receiver) or
 * Cancel (payer). Renders nothing when there are none.
 */
export function PendingSettlementsList({
  settlements,
  people,
  groups,
  groupIds,
  withPersonId,
  showGroupName = true,
  className = "",
}: PendingSettlementsListProps) {
  const currentUserId = useAppStore((s) => s.currentUser?.id ?? "");
  if (!currentUserId) return null;

  const rows = settlements.filter((s) => {
    if (settlementStatusOf(s) !== "pending") return false;
    if (groupIds && !groupIds.has(s.groupId)) return false;
    if (s.from !== currentUserId && s.to !== currentUserId) return false;
    if (withPersonId && s.from !== withPersonId && s.to !== withPersonId) return false;
    return true;
  });
  if (rows.length === 0) return null;

  const nameOf = (id: string) =>
    id === currentUserId
      ? "You"
      : people.find((p) => p.id === id)?.name.split(" ")[0] ?? "Member";

  return (
    <section
      aria-label="Payments awaiting confirmation"
      className={`space-y-2 ${className}`.trim()}
    >
      <h3 className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-muted">
        Awaiting confirmation ({rows.length})
      </h3>
      <div className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone">
        {rows.map((s) => {
          const group = groups.find((g) => g.id === s.groupId);
          const isReceiver = s.to === currentUserId;
          const other = isReceiver ? s.from : s.to;
          return (
            <div key={s.id} className="p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <p className="text-label-lg font-semibold text-light-on-surface">
                    {nameOf(s.from)} → {nameOf(s.to)}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SettlementStatusBadge settlement={s} />
                    {showGroupName && group && (
                      <span className="text-label-sm text-light-on-surface-muted truncate">
                        {group.name}
                      </span>
                    )}
                  </div>
                  <p className="text-caption text-light-on-surface-muted">
                    {isReceiver
                      ? "Did you receive this? Balances change only once you confirm."
                      : `Waiting for ${nameOf(other)} to confirm.`}
                  </p>
                </div>
                <CurrencyText
                  amount={s.amount}
                  className="text-mono-md font-semibold shrink-0 text-light-on-surface"
                />
              </div>
              <PendingSettlementActions
                settlement={s}
                counterpartyName={nameOf(other)}
                archived={!!group?.archivedAt}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
