import { useEffect, useState, type FormEvent } from "react";
import { useAppStore } from "@/core/store";
import { Button } from "@/ui/Button";

/** Edits the signed-in user's UPI ID (friends copy it when settling up). */
export function UpiIdEditor() {
  const currentUser = useAppStore((s) => s.currentUser);
  const updateMyUpiId = useAppStore((s) => s.updateMyUpiId);
  const pushToast = useAppStore((s) => s.pushToast);

  const [upiInput, setUpiInput] = useState(currentUser?.upiId ?? "");
  const [savingUpi, setSavingUpi] = useState(false);
  const [upiError, setUpiError] = useState("");

  useEffect(() => {
    setUpiInput(currentUser?.upiId ?? "");
  }, [currentUser?.upiId]);

  const handleSaveUpi = async (e: FormEvent) => {
    e.preventDefault();
    if (savingUpi) return;
    setUpiError("");
    const trimmed = upiInput.trim();
    if (trimmed && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(trimmed)) {
      setUpiError("Enter a valid UPI ID (e.g. name@okaxis).");
      return;
    }
    setSavingUpi(true);
    try {
      await updateMyUpiId(trimmed || null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save UPI ID.";
      setUpiError(msg);
      pushToast(msg, "error");
    } finally {
      setSavingUpi(false);
    }
  };

  return (
    <div className="px-4 py-3.5 space-y-2">
      <form onSubmit={(e) => void handleSaveUpi(e)} className="space-y-1.5">
        <label
          htmlFor="my-upi-id"
          className="block text-body-md font-semibold text-light-on-surface"
        >
          Your UPI ID
        </label>
        <p className="text-body-sm text-light-on-surface-muted">
          Friends can copy it when they settle up with you.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <input
            id="my-upi-id"
            type="text"
            value={upiInput}
            onChange={(e) => setUpiInput(e.target.value)}
            placeholder="name@okaxis"
            className="min-h-[44px] flex-1 min-w-0 px-3.5 rounded-lg bg-alabaster border border-light-outline-input font-mono text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            loading={savingUpi}
            loadingText="Saving..."
            aria-label="Save UPI ID"
            className="!min-h-[44px] shrink-0"
          >
            Save
          </Button>
          {currentUser?.upiId && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={savingUpi}
              onClick={async () => {
                if (savingUpi) return;
                setUpiError("");
                setSavingUpi(true);
                try {
                  await updateMyUpiId(null);
                  setUpiInput("");
                } catch (err) {
                  const msg =
                    err instanceof Error
                      ? err.message
                      : "Could not remove UPI ID";
                  setUpiError(msg);
                  pushToast(msg, "error");
                } finally {
                  setSavingUpi(false);
                }
              }}
              className="!min-h-[44px] shrink-0 !px-3"
            >
              Clear
            </Button>
          )}
        </div>
      </form>
      {upiError && (
        <p role="alert" className="text-body-sm text-light-error">
          {upiError}
        </p>
      )}
    </div>
  );
}
