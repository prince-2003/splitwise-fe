import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { formatINR } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import type { Group, SyncConflict } from "@/domain/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmAction } from "@/components/ConfirmAction";
import { Icon } from "@/components/Icon";
import { LIST_SPRING, SHEET_SPRING } from "@/components/motion";

export interface ConflictBannerProps {
  groups: Group[];
  onInspectConflict?: (conflict: SyncConflict) => void;
}

/**
 * Amber-tinted Stitch alert banner for resolving 409/404/400 offline sync conflicts.
 */
export function ConflictBanner({
  groups,
  onInspectConflict,
}: ConflictBannerProps) {
  const { conflicts, resolveConflict, pushToast } = useAppStore();
  const [resolvingState, setResolvingState] = useState<{
    id: string;
    action: "recreate" | "overwrite" | "discard";
  } | null>(null);

  const handleResolve = async (
    conflictId: string,
    action: "recreate" | "overwrite" | "discard"
  ) => {
    if (resolvingState) return;
    setResolvingState({ id: conflictId, action });
    try {
      await resolveConflict(conflictId, action);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not resolve conflict",
        "error"
      );
    } finally {
      setResolvingState((cur) => (cur?.id === conflictId ? null : cur));
    }
  };

  return (
    <AnimatePresence initial={false}>
      {conflicts.length > 0 && (
        <motion.div
          key="conflict-banner"
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.98 }}
          transition={SHEET_SPRING}
        >
          <Card variant="amber" padding="md" role="alert" className="space-y-3">
            <div className="flex items-center gap-2 text-on-amber-tint">
              <Icon name="warning" size={18} className="text-amber shrink-0" />
              <h2 className="text-title-md font-semibold">
                {conflicts.length} offline sync{" "}
                {conflicts.length === 1 ? "conflict" : "conflicts"}
              </h2>
            </div>

            <div className="divide-y divide-amber/25">
              <AnimatePresence initial={false}>
                {conflicts.map((c) => {
                  const grp = groups.find((g) => g.id === c.groupId);
                  const isBusy = resolvingState?.id === c.id;
                  const isApplying =
                    isBusy &&
                    (resolvingState?.action === "overwrite" ||
                      resolvingState?.action === "recreate");
                  const isDiscarding =
                    isBusy && resolvingState?.action === "discard";

                  return (
                    <motion.div
                      key={c.id}
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={LIST_SPRING}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-on-amber-tint"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-body-sm font-semibold text-on-amber-tint truncate">
                          {c.localPayload.description}{" "}
                          <span className="font-medium">
                            ({formatINR(c.localPayload.amount)})
                          </span>
                          {grp ? (
                            <span className="text-on-amber-tint/75 font-normal">
                              {" "}
                              · {grp.name}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-label-sm text-on-amber-tint/85">
                          {c.message}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {onInspectConflict && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => onInspectConflict(c)}
                          >
                            Compare
                          </Button>
                        )}

                        {c.reason === "version_mismatch" ? (
                          <Button
                            variant={
                              c.mutationType === "DELETE_EXPENSE"
                                ? "danger"
                                : "primary"
                            }
                            size="sm"
                            loading={isApplying}
                            loadingText="Applying..."
                            disabled={isBusy}
                            onClick={() => void handleResolve(c.id, "overwrite")}
                          >
                            {c.mutationType === "DELETE_EXPENSE"
                              ? "Delete anyway"
                              : "Keep mine"}
                          </Button>
                        ) : c.reason === "validation_rejected" ? (
                          <Button
                            variant="primary"
                            size="sm"
                            loading={isApplying}
                            loadingText="Applying..."
                            disabled={isBusy}
                            onClick={() => void handleResolve(c.id, "overwrite")}
                          >
                            Retry
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            loading={isApplying}
                            loadingText="Applying..."
                            disabled={isBusy}
                            onClick={() => void handleResolve(c.id, "recreate")}
                          >
                            Re-create as new
                          </Button>
                        )}

                        <ConfirmAction
                          compact
                          idleLabel="Discard"
                          confirmLabel="Discard change"
                          busyLabel="Discarding…"
                          ariaLabel={`Discard offline change to ${c.localPayload.description}`}
                          busy={isDiscarding}
                          disabled={isBusy && !isDiscarding}
                          onConfirm={() => handleResolve(c.id, "discard")}
                        />
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
