import { useCallback, useState } from "react";
import { api, type AccountChange } from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { useAppStore } from "@/store";
import { EmailCodeSession } from "@/features/auth/EmailCodeSession";
import { useAccountRecoveryEmailQuery } from "@/features/auth/useAccountRecoveryQueries";

/**
 * The emailed code a signed-in device also needs to change the recovery email or delete the account.
 * It goes to the main inbox, or to the recovery one if the user picks that.
 */
export function AccountChangeCode({
  action,
  consequence,
  finishingText,
  finish,
  onDone,
}: {
  action: AccountChange["action"];
  /** What entering the code does, shown after "Code sent to ...". */
  consequence: string;
  finishingText: string;
  finish: (emailProofToken: string) => Promise<void>;
  onDone: () => void;
}) {
  // Fixed for this step: deleting the account clears the store, which must not send another code.
  const [user] = useState(() => useAppStore.getState().currentUser);
  const recoveryEmail = useAccountRecoveryEmailQuery(true).data?.maskedEmail;
  const [inbox, setInbox] = useState<AccountChange["inbox"]>("main");
  const userId = user?.id ?? "";
  const address = inbox === "main" ? (user?.email ?? "") : (recoveryEmail ?? "your recovery email");

  const request = useCallback(
    () => api.requestChangeCode({ action, inbox }, userId, generateNonce()),
    [action, inbox, userId]
  );

  return (
    <div className="space-y-3">
      <EmailCodeSession
        key={inbox}
        email={address}
        request={request}
        verify={async (code) =>
          (await api.verifyChangeCode({ action, inbox, code }, userId, generateNonce()))
            .emailProofToken
        }
        sentText={
          <>
            Code sent to{" "}
            <strong className="font-semibold text-light-on-surface break-all">{address}</strong>.{" "}
            {consequence}
          </>
        }
        finishingText={finishingText}
        finish={(token) => finish(token)}
        onComplete={onDone}
      />
      {(recoveryEmail || inbox === "recovery") && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setInbox(inbox === "main" ? "recovery" : "main")}
            className="min-h-tap md:min-h-control-sm px-3 rounded-md text-body-sm font-semibold text-light-on-surface-muted underline underline-offset-4 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            {inbox === "main" ? "Use my recovery email instead" : "Use my main email instead"}
          </button>
        </div>
      )}
    </div>
  );
}
