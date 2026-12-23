import { api } from "@/core/apiClient";
import { RecoveryEmailForm } from "@/features/onboarding/RecoveryEmailForm";
import { BottomSheet } from "@/ui/BottomSheet";
import { signInWithRecoveryEmail } from "@/utils/accountRecovery";

interface RecoveryEmailSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** The account's main email. It only names the account: no code is sent to it. */
  email: string;
  onSuccess?: () => void;
}

/** Signs this device in with a code sent to the recovery email. */
export function RecoveryEmailSheet({ isOpen, onClose, email, onSuccess }: RecoveryEmailSheetProps) {
  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Sign in with your recovery email"
      subtitle="You don't need access to your main email."
      maxWidthClass="md:max-w-[440px]"
    >
      <div className="p-4 sm:p-5">
        {isOpen && (
          <RecoveryEmailForm
            intro="Enter the recovery email you added to this account."
            sentText="If that's the recovery email for this account, we sent a code to it."
            finishingText="Code accepted. Signing you in..."
            request={(recoveryEmail) => api.requestRecoverySignIn({ email, recoveryEmail })}
            verify={async (recoveryEmail, code) =>
              (await api.verifyRecoverySignIn({ email, recoveryEmail, code })).recoveryProofToken
            }
            finish={async (recoveryEmail, recoveryProofToken) => {
              await signInWithRecoveryEmail({ email, recoveryEmail, recoveryProofToken });
            }}
            onDone={() => {
              onClose();
              onSuccess?.();
            }}
          />
        )}
      </div>
    </BottomSheet>
  );
}
