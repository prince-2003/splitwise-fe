import { useEffect, useState } from "react";
import { getAccountKeyKid } from "@/lib/deviceAuth";
import { useAccountDevicesQuery } from "@/lib/useSplitrData";
import { useAppStore } from "@/store";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { formatShortDate } from "@/domain/ledger/format";

/** After signing in without a device or passkey: a lost phone should not stay signed in. */
export function OldDeviceSheet() {
  const asked = useAppStore((s) => s.askAboutOldDevice);
  const knownKid = useAppStore((s) => s.accountKids[s.currentUser?.id ?? ""]);
  const revokeAccountDevice = useAppStore((s) => s.revokeAccountDevice);
  const { data: devices } = useAccountDevicesQuery(asked);
  const [kid, setKid] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (asked) void getAccountKeyKid().then(setKid);
  }, [asked]);

  // `knownKid` is this device, or the key it lost, which is removed on its own.
  const others = asked && kid && devices ? devices.filter((d) => d.kid !== kid && d.kid !== knownKid) : null;
  const done = () => {
    setError("");
    useAppStore.setState({ askAboutOldDevice: false });
  };
  const nothingToAsk = others?.length === 0;
  useEffect(() => {
    if (nothingToAsk) useAppStore.setState({ askAboutOldDevice: false });
  }, [nothingToAsk]);

  const remove = async (deviceKid: string) => {
    setRemoving(deviceKid);
    setError("");
    try {
      await revokeAccountDevice(deviceKid);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that device.");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <BottomSheet
      isOpen={!!others?.length}
      onClose={done}
      title="Still have your old device?"
      subtitle="Remove any device you lost or gave away"
      maxWidthClass="md:max-w-[440px]"
    >
      <div className="p-4 sm:p-5 space-y-4">
        <ul className="rounded-xl border border-warm-stone divide-y divide-warm-stone">
          {others?.map((d) => (
            <li key={d.kid} className="flex items-center justify-between gap-3 px-4 py-2.5 min-h-tap-lg">
              <span className="min-w-0">
                <span className="block text-body-md font-semibold text-light-on-surface break-words">
                  {d.label}
                </span>
                {d.addedAt && (
                  <span className="block text-body-sm text-light-on-surface-muted">
                    Added {formatShortDate(d.addedAt)}
                  </span>
                )}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={`Remove ${d.label}`}
                loading={removing === d.kid}
                loadingText="Removing..."
                disabled={removing !== null}
                onClick={() => void remove(d.kid)}
                className="shrink-0"
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <p className="text-body-sm text-light-on-surface-muted">
          A removed device is signed out and can&apos;t open your groups.
        </p>
        {error && (
          <p role="alert" className="text-body-sm text-light-error">
            {error}
          </p>
        )}
        <Button type="button" variant="primary" onClick={done} className="w-full min-h-tap-lg">
          I still have {others?.length === 1 ? "it" : "them"}
        </Button>
      </div>
    </BottomSheet>
  );
}
