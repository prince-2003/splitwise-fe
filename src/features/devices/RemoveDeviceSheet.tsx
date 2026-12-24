import { useState } from "react";
import { createPortal } from "react-dom";
import type { RemovableDevice } from "@/domain/deviceLimit";
import { formatShortDate } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";

/**
 * Shown when adding a device to a full account: pick the one to sign out.
 * `devices` comes least recently used first, so the first one is preselected.
 */
export function RemoveDeviceSheet({
  devices,
  busy,
  signingIn = false,
  onCancel,
  onConfirm,
}: {
  devices: RemovableDevice[];
  busy: boolean;
  /** This is the new device, not the one approving it. */
  signingIn?: boolean;
  onCancel: () => void;
  onConfirm: (kid: string) => void;
}) {
  const [picked, setPicked] = useState("");
  // Falls back to the first one when nothing is picked or the picked one is gone from a new list.
  const chosen = devices.find((d) => d.kid === picked) ?? devices[0];
  const cancel = () => {
    if (!busy) onCancel();
  };

  return (
    <BottomSheet
      isOpen={devices.length > 0}
      onClose={cancel}
      title="Choose a device to remove"
      subtitle="You have reached the device limit"
    >
      <div className="p-4 sm:p-5 space-y-4">
        <p className="text-body-md text-light-on-surface">
          {signingIn ? "To sign in here" : "To add the new device"}, one of your other devices has to be
          signed out.
        </p>
        <fieldset
          disabled={busy}
          className="rounded-xl border border-warm-stone divide-y divide-warm-stone"
        >
          <legend className="sr-only">Device to remove</legend>
          {devices.map((d) => (
            <label
              key={d.kid}
              className="flex items-center gap-3 px-4 py-2.5 min-h-tap-lg cursor-pointer"
            >
              <input
                type="radio"
                name="device-to-remove"
                checked={d.kid === chosen?.kid}
                onChange={() => setPicked(d.kid)}
                className="h-4 w-4 shrink-0 accent-obsidian"
              />
              <span className="min-w-0">
                <span className="block text-body-md font-semibold text-light-on-surface break-words">
                  {d.label}
                </span>
                {d.lastUsedAt && (
                  <span className="block text-body-sm text-light-on-surface-muted">
                    Last used {formatShortDate(d.lastUsedAt)}
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="ghost" disabled={busy} onClick={cancel}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            loadingText={signingIn ? "Signing in..." : "Approving..."}
            onClick={() => chosen && onConfirm(chosen.kid)}
          >
            {signingIn ? "Remove and sign in" : "Remove and approve"}
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}

/** The same choice on the device that is signing in, for every route (see `withDeviceChoice`). */
export function SignInDevicePicker() {
  const picker = useAppStore((s) => s.devicePicker);
  // In the body, so it opens above the sheet that started the sign-in.
  return createPortal(
    <RemoveDeviceSheet
      signingIn
      devices={picker?.devices ?? []}
      busy={picker?.busy ?? false}
      onCancel={() => picker?.cancel()}
      onConfirm={(kid) => picker?.choose(kid)}
    />,
    document.body
  );
}
