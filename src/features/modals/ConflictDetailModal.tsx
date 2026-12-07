import { useEffect, useState } from "react";
import { CATEGORY_META } from "@/core/categories";
import { formatINR, formatShortDate } from "@/core/ledger";
import { useAppStore } from "@/core/store";
import type { SyncConflict } from "@/core/types";
import { useSplitrData } from "@/hooks/useSplitrData";
import { Badge } from "@/ui/Badge";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { Icon } from "@/ui/Icon";

export interface ConflictDetailModalProps {
  conflict: SyncConflict | null;
  onClose: () => void;
}

const REASON_LABELS: Record<SyncConflict["reason"], string> = {
  version_mismatch: "Edited on another device",
  deleted: "Deleted on server",
  not_found: "Not found on server",
  validation_rejected: "Rejected by server",
};

interface CompareRowProps {
  label: string;
  server: string;
  local: string;
  mono?: boolean;
  same?: boolean;
}

function CompareRow({ label, server, local, mono, same }: CompareRowProps) {
  const valueCls = `text-body-sm break-words ${mono ? "tabular-mono" : ""}`;
  return (
    <div className="grid grid-cols-[minmax(0,5.5rem)_1fr_1fr] gap-x-3 py-1.5 items-start">
      <span className="text-label-sm text-light-on-surface-muted pt-0.5">
        {label}
      </span>
      <span className={`${valueCls} text-light-on-surface-muted`}>{server}</span>
      <span
        className={`${valueCls} ${
          same
            ? "text-light-on-surface"
            : "font-semibold text-light-on-surface bg-amber-tint rounded px-1 -mx-1"
        }`}
      >
        {local}
        {!same && <span className="sr-only"> (changed)</span>}
      </span>
    </div>
  );
}

export function ConflictDetailModal({
  conflict,
  onClose,
}: ConflictDetailModalProps) {
  const { currentUser, resolveConflict } = useAppStore();
  const { groups, people, expenses } = useSplitrData();

  const [resolvingAction, setResolvingAction] = useState<
    "overwrite" | "recreate" | "discard" | null
  >(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setResolvingAction(null);
    setError("");
  }, [conflict?.id]);

  const group = conflict ? groups.find((g) => g.id === conflict.groupId) : undefined;
  const currentUserId = currentUser?.id ?? "";
  const resolvePersonName = (personId: string) => {
    if (personId && personId === currentUserId) return "You";
    return people.find((p) => p.id === personId)?.name || "Member";
  };

  const primaryAction: {
    action: "overwrite" | "recreate";
    label: string;
  } =
    conflict?.reason === "version_mismatch"
      ? {
          action: "overwrite",
          label:
            conflict.mutationType === "DELETE_EXPENSE"
              ? "Delete anyway"
              : "Keep mine",
        }
      : conflict?.reason === "validation_rejected"
        ? { action: "overwrite", label: "Retry" }
        : { action: "recreate", label: "Re-create as new" };

  const handleResolve = async (
    action: "overwrite" | "recreate" | "discard"
  ) => {
    if (!conflict) return;
    setError("");
    setResolvingAction(action);
    try {
      await resolveConflict(conflict.id, action);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not resolve conflict."
      );
    } finally {
      setResolvingAction(null);
    }
  };

  const busy = resolvingAction !== null;

  const serverExpense =
    conflict?.expenseId && conflict.reason === "version_mismatch"
      ? expenses.find((e) => e.id === conflict.expenseId)
      : undefined;
  const isDelete = conflict?.mutationType === "DELETE_EXPENSE";
  const splitsText = (splits: { id: string; share: number }[]) =>
    splits.length === 0
      ? "—"
      : splits
          .map((sp) => `${resolvePersonName(sp.id)} ${formatINR(sp.share)}`)
          .join(", ");
  const categoryText = (c?: string) =>
    c ? (CATEGORY_META[c as keyof typeof CATEGORY_META]?.label ?? c) : "—";
  const dateText = (d?: string) => (d ? formatShortDate(d) : "—");

  const compareRows: CompareRowProps[] = conflict
    ? [
        {
          label: "Description",
          server: serverExpense?.title ?? "—",
          local: conflict.localPayload.description,
        },
        {
          label: "Amount",
          server: serverExpense ? formatINR(serverExpense.amount) : "—",
          local: formatINR(conflict.localPayload.amount),
          mono: true,
        },
        {
          label: "Paid by",
          server: serverExpense ? resolvePersonName(serverExpense.paidBy) : "—",
          local: resolvePersonName(conflict.localPayload.paid_by),
        },
        {
          label: "Date",
          server: dateText(serverExpense?.date),
          local: dateText(conflict.localPayload.expenseDate),
        },
        {
          label: "Category",
          server: categoryText(serverExpense?.category),
          local: categoryText(conflict.localPayload.category),
        },
        {
          label: "Split",
          server: serverExpense
            ? splitsText(
                serverExpense.splits.map((sp) => ({
                  id: sp.personId,
                  share: sp.share,
                }))
              )
            : "—",
          local: splitsText(conflict.localPayload.split_details),
        },
        ...(conflict.localPayload.notes || serverExpense?.notes
          ? [
              {
                label: "Note",
                server: serverExpense?.notes || "—",
                local: conflict.localPayload.notes || "—",
              },
            ]
          : []),
      ].map((row) => ({
        ...row,
        // Without a server copy there's nothing to compare against.
        same: !serverExpense || row.server === row.local,
      }))
    : [];

  return (
    <BottomSheet
      isOpen={!!conflict}
      onClose={onClose}
      title="Sync conflict"
      subtitle={group ? `${group.name} • Review local change` : "Review local change"}
      maxWidthClass="md:max-w-[520px]"
    >
      {conflict && (
        <div className="p-4 sm:p-5 space-y-4">
        {/* Conflict Reason & Message */}
        <Card variant="amber" padding="md" className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-label-lg text-on-amber-tint">
              <Icon name="warning" size={18} />
              <span>{REASON_LABELS[conflict.reason]}</span>
            </span>
            {typeof conflict.currentVersion === "number" && (
              <Badge variant="outline" size="sm" className="tabular-mono">
                Server v{conflict.currentVersion}
              </Badge>
            )}
          </div>
          <p className="text-body-sm text-on-amber-tint">{conflict.message}</p>
        </Card>

        {/* Server version vs. your change */}
        <Card variant="subtle" padding="md" className="space-y-2">
          <div className="grid grid-cols-[minmax(0,5.5rem)_1fr_1fr] gap-x-3 text-label-sm text-light-on-surface-muted pb-1.5 border-b border-warm-stone">
            <span />
            <span>{serverExpense ? "On server now" : "On server"}</span>
            <span>Your change</span>
          </div>
          {isDelete ? (
            <>
              {compareRows.map((row) => (
                <CompareRow key={row.label} {...row} local={row.server} same />
              ))}
              <p className="pt-2 text-body-sm font-semibold text-light-error">
                Your change: delete this expense.
              </p>
            </>
          ) : (
            compareRows.map((row) => <CompareRow key={row.label} {...row} />)
          )}
          {!serverExpense && conflict.reason === "version_mismatch" && (
            <p className="pt-1 text-body-sm text-light-on-surface-muted">
              The latest server version isn&rsquo;t loaded on this device yet.
            </p>
          )}
        </Card>

        {error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {error}
          </p>
        )}

        {/* Resolution Buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-warm-stone">
          <ConfirmAction
            idleLabel="Discard my change"
            confirmLabel="Discard"
            busyLabel="Discarding…"
            busy={resolvingAction === "discard"}
            disabled={busy && resolvingAction !== "discard"}
            onConfirm={() => handleResolve("discard")}
          />
          <Button
            variant={
              conflict.mutationType === "DELETE_EXPENSE" ? "danger" : "primary"
            }
            loading={resolvingAction === primaryAction.action}
            loadingText="Applying..."
            disabled={busy}
            onClick={() => void handleResolve(primaryAction.action)}
          >
            {primaryAction.label}
          </Button>
        </div>
        </div>
      )}
    </BottomSheet>
  );
}
