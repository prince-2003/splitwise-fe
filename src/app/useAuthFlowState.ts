import { useCallback, useEffect, useState } from "react";
import type { Person } from "@/core/types";

interface AuthFlowInput {
  hasTrustedAccountAccess: boolean;
  currentUser: Person | null | undefined;
  pendingApprovalRequestId: string | undefined;
}

/** Onboarding, welcome-recovery and device-verification screen flags. */
export function useAuthFlowState({
  hasTrustedAccountAccess,
  currentUser,
  pendingApprovalRequestId,
}: AuthFlowInput) {
  const [verifyScreenMode, setVerifyScreenMode] = useState(false);
  const [verifyDismissed, setVerifyDismissed] = useState(false);
  const [welcomeRecoveryMode, setWelcomeRecoveryMode] = useState(false);
  const [onboarded, setOnboarded] = useState<boolean>(() => {
    try {
      return localStorage.getItem("splitr_onboarded") === "1";
    } catch {
      return false;
    }
  });

  const handleCompleteOnboarding = useCallback(() => {
    try {
      localStorage.setItem("splitr_onboarded", "1");
    } catch {
      // Ignore storage errors in restricted contexts
    }
    setOnboarded(true);
  }, []);

  // Reset verify override once the user has trusted account access or signed out
  useEffect(() => {
    if (hasTrustedAccountAccess || !currentUser) {
      setVerifyScreenMode(false);
    }
  }, [hasTrustedAccountAccess, currentUser]);

  // Reset verification dismissal when approval request or signed-in user changes
  useEffect(() => {
    setVerifyDismissed(false);
  }, [pendingApprovalRequestId, currentUser?.id]);

  // Reset welcome recovery mode once signed in
  useEffect(() => {
    if (currentUser) {
      setWelcomeRecoveryMode(false);
    }
  }, [currentUser]);

  return {
    verifyScreenMode,
    setVerifyScreenMode,
    verifyDismissed,
    setVerifyDismissed,
    welcomeRecoveryMode,
    setWelcomeRecoveryMode,
    onboarded,
    handleCompleteOnboarding,
  };
}
