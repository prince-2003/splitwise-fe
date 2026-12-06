import { useEffect, useState } from "react";
import { CATEGORY_META } from "@/core/categories";
import { formatShortDate } from "@/core/ledger";
import { useAppStore } from "@/core/store";
import type { SyncConflict } from "@/core/types";
import { useSplitrData } from "@/hooks/useSplitrData";
import { Badge } from "@/ui/Badge";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { CurrencyText } from "@/ui/CurrencyText";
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

export function ConflictDetailModal({
  conflict,
  onClose,
}: ConflictDetailModalProps) {
  const { currentUser, resolveConflict } = useAppStore();
  const { groups, people } = useSplitrData();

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
              ? "Force Delete"
              : "Keep Mine",
        }
      : conflict?.reason === "validation_rejected"
        ? { action: "overwrite", label: "Retry" }
        : { action: "recreate", label: "Re-create as New" };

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

        {/* Local Payload Inspection */}
        <Card variant="subtle" padding="md" className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-label-sm text-light-on-surface-muted">
                Description
              </span>
              <p className="text-title-md text-light-on-surface break-words mt-0.5">
                {conflict.localPayload.description}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="block text-label-sm text-light-on-surface-muted">
                Amount
              </span>
              <CurrencyText
                amount={conflict.localPayload.amount}
                className="text-mono-lg text-light-on-surface block mt-0.5"
              />
            </div>
          </div>

          <div className="pt-2.5 border-t border-warm-stone flex items-center justify-between gap-2 text-body-sm">
            <span className="text-light-on-surface-muted">Paid by</span>
            <span className="font-semibold text-light-on-surface">
              {resolvePersonName(conflict.localPayload.paid_by)}
            </span>
          </div>

          {(conflict.localPayload.category || conflict.localPayload.expenseDate) && (
            <div className="pt-2.5 border-t border-warm-stone flex flex-wrap items-center justify-between gap-2 text-body-sm">
              {conflict.localPayload.category && (
                <span className="text-light-on-surface-muted">
                  Category:{" "}
                  <strong className="font-semibold text-light-on-surface">
                    {CATEGORY_META[conflict.localPayload.category]?.label ??
                      conflict.localPayload.category}
                  </strong>
                </span>
              )}
              {conflict.localPayload.expenseDate && (
                <span className="text-light-on-surface-muted">
                  Date:{" "}
                  <strong className="font-semibold text-light-on-surface tabular-mono">
                    {formatShortDate(conflict.localPayload.expenseDate)}
                  </strong>
                </span>
              )}
            </div>
          )}

          {conflict.localPayload.notes && (
            <div className="pt-2.5 border-t border-warm-stone text-body-sm">
              <span className="block text-label-sm text-light-on-surface-muted">
                Note
              </span>
              <p className="text-light-on-surface mt-0.5 whitespace-pre-wrap break-words">
                {conflict.localPayload.notes}
              </p>
            </div>
          )}

          {conflict.localPayload.split_details.length > 0 && (
            <div className="pt-2.5 border-t border-warm-stone space-y-1.5">
              <span className="block text-label-sm text-light-on-surface-muted">
                Split details
              </span>
              <div className="bg-light-surface-card border border-warm-stone rounded-lg divide-y divide-warm-stone">
                {conflict.localPayload.split_details.map((s) => (
                  <div
                    key={s.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-body-sm"
                  >
                    <span className="text-light-on-surface truncate">
                      {resolvePersonName(s.id)}
                    </span>
                    <CurrencyText
                      amount={s.share}
                      className="text-mono-sm font-semibold text-light-on-surface"
                    />
                  </div>
                ))}
              </div>
            </div>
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
          <Button
            variant="secondary"
            loading={resolvingAction === "discard"}
            loadingText="Discarding..."
            disabled={busy}
            onClick={() => void handleResolve("discard")}
          >
            Discard
          </Button>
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
