import { useState } from "react";
import { createPortal } from "react-dom";
import { DEVICE_LIMIT_REACHED_CODE } from "@/contract";
import { ApiError } from "@/core/apiClient";
import { useAppStore } from "@/core/store";
import type { IncomingApprovalRequest } from "@/core/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";
import { RemoveDeviceSheet, type RemovableDevice } from "@/features/banners/RemoveDeviceSheet";

function normalizeCode(code: string): string {
  return code.replace(/\D+/g, "");
}

function formatRequestedAt(createdAt: string): string {
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return "";
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  return mins < 1 ? " just now" : ` ${mins} min ago`;
}

function formatExpiry(expiresAt?: string): string {
  if (!expiresAt) return "";
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return "";
  const mins = Math.round((ts - Date.now()) / 60_000);
  if (mins <= 0) return "Expiring now";
  return `Expires in ${mins} min`;
}

/** The devices to choose from when the server says the account is full; null for any other error. */
function devicesToChooseFrom(err: unknown): RemovableDevice[] | null {
  if (!(err instanceof ApiError) || err.data.code !== DEVICE_LIMIT_REACHED_CODE) return null;
  return Array.isArray(err.data.devices) && err.data.devices.length > 0
    ? (err.data.devices as RemovableDevice[])
    : null;
}

/**
 * A sign-in request from a new device waiting for approval on a trusted one.
 * Approving needs the 6-digit code shown on the new device, verified by the
 * server, so a blind tap on an attacker's request can't approve it.
 */
export function IncomingApprovalCard({
  req,
}: {
  req: IncomingApprovalRequest;
}) {
  const respondIncomingApproval = useAppStore((s) => s.respondIncomingApproval);
  const pushToast = useAppStore((s) => s.pushToast);
  const [typed, setTyped] = useState("");
  const [codeError, setCodeError] = useState("");
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  // Set only by the server, after it has accepted the code.
  const [removable, setRemovable] = useState<RemovableDevice[]>([]);
  const code = normalizeCode(typed);
  const expiry = formatExpiry(req.expiresAt);

  const respond = async (action: "approve" | "deny", removeKid?: string) => {
    if (busy) return;
    if (action === "approve" && code.length !== 6) return;
    setBusy(action);
    setCodeError("");
    try {
      await respondIncomingApproval(
        req._id,
        action,
        action === "approve" ? code : undefined,
        ...(removeKid ? [removeKid] : [])
      );
      setRemovable([]);
    } catch (err) {
      const devices = devicesToChooseFrom(err);
      setRemovable(devices ?? []);
      if (devices) return;
      const message =
        err instanceof Error ? err.message : "Could not process sign-in request";
      if (action === "approve") setCodeError(message);
      else pushToast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card
      variant="obsidian"
      padding="md"
      role="alert"
      data-testid="incoming-approval-card"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-light-secondary flex items-center justify-center shrink-0">
          <Icon name="verified_user" size={18} className="text-emerald" />
        </div>
        <div className="min-w-0">
          <p className="text-body-sm text-on-obsidian">
            A device calling itself{" "}
            <strong className="font-semibold">{req.deviceLabel}</strong> wants
            to sign in to your Splitr
            {formatRequestedAt(req.createdAt)}.
            {expiry && (
              <span className="ml-1 text-warm-stone">({expiry})</span>
            )}
          </p>
          <p className="text-body-sm text-warm-stone mt-0.5">
            Only approve if you started this yourself. Type the code shown on
            that device:
          </p>
          <label htmlFor={`approval-code-${req._id}`} className="sr-only">
            6-digit code shown on the new device
          </label>
          <input
            id={`approval-code-${req._id}`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            value={typed}
            onChange={(e) => {
              setTyped(normalizeCode(e.target.value).slice(0, 6));
              setCodeError("");
            }}
            disabled={!!busy}
            aria-invalid={Boolean(codeError)}
            aria-describedby={codeError ? `approval-code-err-${req._id}` : undefined}
            className="mt-2 w-36 min-h-tap rounded-lg bg-light-secondary border border-warm-stone/40 px-3 text-base font-mono tracking-wider text-on-obsidian placeholder:text-warm-stone/60 focus:outline-none focus:ring-2 focus:ring-emerald"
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
          loading={busy === "deny"}
          loadingText="Denying..."
          disabled={!!busy}
          onClick={() => void respond("deny")}
          className="bg-light-secondary text-on-obsidian hover:bg-light-secondary/80"
        >
          Deny
        </Button>
        <Button
          variant="emerald"
          size="sm"
          loading={busy === "approve"}
          loadingText="Approving..."
          disabled={!!busy || code.length !== 6}
          onClick={() => void respond("approve")}
        >
          <Icon name="check" size={15} />
          <span>Approve</span>
        </Button>
      </div>

      {/* Outside the card: it is an alert inside an animated (transformed) banner. */}
      {createPortal(
        <RemoveDeviceSheet
          devices={removable}
          busy={busy === "approve"}
          onCancel={() => setRemovable([])}
          onConfirm={(kid) => void respond("approve", kid)}
        />,
        document.body
      )}
    </Card>
  );
}
