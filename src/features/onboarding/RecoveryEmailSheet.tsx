import { useState } from "react";
import { api, getEmailErrorCode, describeEmailError } from "@/core/apiClient";
import { useAppStore } from "@/core/store";
import { EmailCodeSession } from "@/features/onboarding/EmailCodeSession";
import { RecoveryEmailForm } from "@/features/onboarding/RecoveryEmailForm";
import { BottomSheet } from "@/ui/BottomSheet";
import { signInWithRecoveryEmail } from "@/utils/accountRecovery";

interface RecoveryEmailSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** The account's main email. */
  email: string;
  onSuccess?: () => void;
}

/** Signs this device in with a code from the main inbox and one from the recovery email. */
export function RecoveryEmailSheet({ isOpen, onClose, email, onSuccess }: RecoveryEmailSheetProps) {
  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Sign in with your recovery email"
      subtitle="You need a code from both inboxes."
      maxWidthClass="md:max-w-[440px]"
    >
      <div className="p-4 sm:p-5">
        {isOpen && (
          <RecoverySteps
            email={email}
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

function RecoverySteps({ email, onDone }: { email: string; onDone: () => void }) {
  const address = email.trim().toLowerCase();
  // A copy: signing in clears the stored one, which must not bring the first step back.
  const [proof, setProof] = useState(() => {
    const stored = useAppStore.getState().signInProof;
    return stored?.email === address ? stored.token : null;
  });
  const [restarted, setRestarted] = useState("");

  if (!proof) {
    return (
      <div className="space-y-3">
        {restarted && (
          <p role="alert" className="text-body-sm text-light-error">
            {restarted}
          </p>
        )}
        <EmailCodeSession
          email={email}
          purpose="sign_in"
          finish={async (token) => {
            // Kept in the store too, so closing this sheet does not cost another code.
            useAppStore.setState({ signInProof: { email: address, token } });
            setRestarted("");
            setProof(token);
          }}
          onComplete={() => {}}
        />
      </div>
    );
  }

  // Either code may have run out by now: both steps then start again from the main inbox.
  const orRestart = async <T,>(call: Promise<T>): Promise<T> => {
    try {
      return await call;
    } catch (err) {
      if (getEmailErrorCode(err) === "EMAIL_PROOF_INVALID") {
        setRestarted(describeEmailError(err));
        useAppStore.setState({ signInProof: null });
        setProof(null);
      }
      throw err;
    }
  };
  const attempt = (recoveryEmail: string) => ({ email, emailProofToken: proof, recoveryEmail });

  return (
    <RecoveryEmailForm
      intro="Enter the recovery email you added to this account."
      sentText="If that's the recovery email for this account, we sent a code to it."
      finishingText="Codes accepted. Signing you in..."
      request={(typed) => orRestart(api.requestRecoverySignIn(attempt(typed)))}
      verify={async (typed, code) =>
        (await orRestart(api.verifyRecoverySignIn({ ...attempt(typed), code }))).recoveryProofToken
      }
      finish={async (typed, recoveryProofToken) => {
        await orRestart(signInWithRecoveryEmail({ ...attempt(typed), recoveryProofToken }));
      }}
      onDone={onDone}
    />
  );
}
