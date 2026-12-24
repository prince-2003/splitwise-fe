import { useCallback, useEffect, useState } from "react";
import type { Person } from "@/domain/types";

interface AuthFlowInput {
  hasTrustedAccountAccess: boolean;
  currentUser: Person | null | undefined;
  pendingApprovalRequestId: string | undefined;
}

const ONBOARDED_KEY = "splitr_onboarded";

/**
 * The intro carousel is a phone/installed-app experience. Desktop browsers go
 * straight to the sign-in screen.
 */
export function isPwaOrMobile(): boolean {
  if (typeof window === "undefined") return false;
  const mq = (q: string) => Boolean(window.matchMedia?.(q)?.matches);
  const installed =
    mq("(display-mode: standalone)") ||
    mq("(display-mode: fullscreen)") ||
    mq("(display-mode: minimal-ui)") ||
    (navigator as { standalone?: boolean }).standalone === true;
  const mobile =
    mq("(max-width: 767px)") || mq("(hover: none) and (pointer: coarse)");
  return installed || mobile;
}

function readOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeOnboarded(): void {
  try {
    localStorage.setItem(ONBOARDED_KEY, "1");
  } catch {
    // Ignore storage errors in restricted contexts
  }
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
  // Which Welcome screen to open ("choose" = the two-button chooser).
  const [welcomeStartMode, setWelcomeStartMode] = useState<
    "choose" | "new" | "existing"
  >("choose");
  // `onboarded` = skip the carousel: already seen it, or not on a phone/PWA.
  const [onboarded, setOnboarded] = useState<boolean>(
    () => readOnboarded() || !isPwaOrMobile()
  );

  const handleCompleteOnboarding = useCallback(() => {
    writeOnboarded();
    setOnboarded(true);
  }, []);

  // Anyone who has signed in on this device (sign-in, recovery, invite link)
  // has been onboarded: signing out must land on sign-in, not the carousel.
  useEffect(() => {
    if (currentUser) handleCompleteOnboarding();
  }, [currentUser, handleCompleteOnboarding]);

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
      setWelcomeStartMode("choose");
    }
  }, [currentUser]);

  return {
    verifyScreenMode,
    setVerifyScreenMode,
    verifyDismissed,
    setVerifyDismissed,
    welcomeRecoveryMode,
    setWelcomeRecoveryMode,
    welcomeStartMode,
    setWelcomeStartMode,
    onboarded,
    handleCompleteOnboarding,
  };
}
