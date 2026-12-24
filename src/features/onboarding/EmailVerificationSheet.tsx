import { useCallback } from "react";
import { useAppStore } from "@/store";
import { EmailCodeSession } from "@/features/onboarding/EmailCodeSession";
import { BottomSheet } from "@/components/BottomSheet";

/**
 * Sheet that runs the email-code flow for an already signed-in user:
 * - "verify": confirm the account email (unlocks groups that invited it)
 * - "upgrade": a group-only device (e.g. from an owner recovery link) proves
 *   its email to become a full account device
 */
export function EmailVerificationSheet() {
  const mode = useAppStore((s) => s.emailSheet);
  const closeEmailSheet = useAppStore((s) => s.closeEmailSheet);
  const email = useAppStore((s) => s.currentUser?.email ?? "");
  const name = useAppStore((s) => s.currentUser?.name ?? "");
  const loginUser = useAppStore((s) => s.loginUser);
  const confirmEmailVerification = useAppStore((s) => s.confirmEmailVerification);
  const pushToast = useAppStore((s) => s.pushToast);

  const finish = useCallback(
    async (
      emailProofToken: string,
      opts: { replaceExistingDevices: boolean }
    ) => {
      if (mode === "verify") {
        await confirmEmailVerification(emailProofToken);
        return;
      }
      const outcome = await loginUser(name, email, {
        emailProofToken,
        replaceExistingDevices: opts.replaceExistingDevices,
      });
      if (outcome === "needs_approval") {
        pushToast(
          "Approve this device from another signed-in device to finish",
          "info"
        );
      }
      return outcome;
    },
    [mode, confirmEmailVerification, loginUser, name, email, pushToast]
  );

  const approveElsewhere = useCallback(async () => {
    await loginUser(name, email);
    closeEmailSheet();
    pushToast("Approve this device from another signed-in device", "info");
  }, [loginUser, name, email, closeEmailSheet, pushToast]);

  return (
    <BottomSheet
      isOpen={!!mode}
      onClose={closeEmailSheet}
      title="Verify your email"
      subtitle={
        mode === "upgrade"
          ? "Prove this email is yours to use Splitr fully on this device."
          : "Verify your email to unlock groups you're invited to."
      }
      maxWidthClass="md:max-w-[440px]"
    >
      <div className="p-4 sm:p-5">
        {mode && email && (
          <EmailCodeSession
            key={`${mode}:${email}`}
            email={email}
            purpose={mode === "verify" ? "verify_email" : "sign_in"}
            finish={finish}
            onApproveElsewhere={mode === "upgrade" ? approveElsewhere : undefined}
            onComplete={closeEmailSheet}
          />
        )}
      </div>
    </BottomSheet>
  );
}
