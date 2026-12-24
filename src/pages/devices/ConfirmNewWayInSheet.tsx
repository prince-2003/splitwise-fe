import { useState, type ReactNode } from "react";
import type { AccountChange, NewWayInProof } from "@/lib/api";
import { confirmWithPasskey, isPasskeyCancelledError } from "@/lib/accountRecovery";
import { AccountChangeCode } from "@/features/auth/AccountChangeCode";
import { QUIET_LINK } from "@/features/auth/welcome/shared";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";

export type NewWayIn = Extract<AccountChange["action"], "add_passkey" | "new_backup_codes">;

const COPY: Record<NewWayIn, { title: string; consequence: string }> = {
  add_passkey: { title: "Add another passkey", consequence: "Next, you create the passkey." },
  new_backup_codes: {
    title: "Get new backup codes",
    consequence: "Entering it replaces your old backup codes.",
  },
};

/** Another passkey or new backup codes need an existing passkey, or an emailed code. */
export function ConfirmNewWayInSheet({
  action,
  userId,
  hasPasskey,
  onProof,
  onClose,
  children,
}: {
  /** Null while closed. */
  action: NewWayIn | null;
  userId: string;
  hasPasskey: boolean;
  /** Makes the change. Throwing shows the message and lets the user try again. */
  onProof: (proof: NewWayInProof) => Promise<void>;
  onClose: () => void;
  /** What is left to do once confirmed; replaces the check. */
  children?: ReactNode;
}) {
  return (
    <BottomSheet
      isOpen={!!action}
      onClose={onClose}
      title={action ? COPY[action].title : ""}
      subtitle={children ? undefined : "First, confirm it's you."}
      maxWidthClass="md:max-w-[440px]"
    >
      <div className="p-4 sm:p-5">
        {children ??
          (action && (
            <Check action={action} userId={userId} hasPasskey={hasPasskey} onProof={onProof} />
          ))}
      </div>
    </BottomSheet>
  );
}

function Check({
  action,
  userId,
  hasPasskey,
  onProof,
}: {
  action: NewWayIn;
  userId: string;
  hasPasskey: boolean;
  onProof: (proof: NewWayInProof) => Promise<void>;
}) {
  const [byEmail, setByEmail] = useState(!hasPasskey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (byEmail) {
    return (
      <AccountChangeCode
        action={action}
        consequence={COPY[action].consequence}
        finishingText="Code accepted."
        finish={(emailProofToken) => onProof({ emailProofToken })}
        onDone={() => {}}
      />
    );
  }

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await onProof(await confirmWithPasskey(userId));
    } catch (err) {
      setError(
        isPasskeyCancelledError(err)
          ? "No passkey was used. Try again, or use an emailed code."
          : err instanceof Error
            ? err.message
            : "Could not check your passkey."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-center">
      <Button
        variant="primary"
        loading={busy}
        loadingText="Checking passkey..."
        disabled={busy}
        onClick={() => void confirm()}
        className="w-full min-h-tap-lg"
      >
        <Icon name="key" size={16} />
        <span>Use a passkey</span>
      </Button>
      {error && (
        <p role="alert" className="text-body-sm text-light-error">
          {error}
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => setByEmail(true)} className={QUIET_LINK}>
        Email me a code instead
      </button>
    </div>
  );
}
