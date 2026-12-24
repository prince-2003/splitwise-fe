import type { ComponentProps } from "react";
import { ApprovalBanners } from "@/features/devices/ApprovalBanners";
import { ConflictBanner } from "@/features/expenses/ConflictBanner";
import { EmailVerificationBanner } from "@/features/auth/EmailVerificationBanner";
import { SecurityAlertBanner } from "@/features/devices/SecurityAlertBanner";

type ApprovalBannersProps = ComponentProps<typeof ApprovalBanners>;

interface WorkspaceBannersProps extends ApprovalBannersProps {
  onInspectConflict: NonNullable<
    ComponentProps<typeof ConflictBanner>["onInspectConflict"]
  >;
}

/** Security alert, approval request and sync-conflict banners above the workspace. */
export function WorkspaceBanners({
  groups,
  hasTrustedAccountAccess,
  incomingApprovals,
  wsConnected,
  onInspectConflict,
}: WorkspaceBannersProps) {
  return (
    <>
      <SecurityAlertBanner />
      <EmailVerificationBanner />
      <ApprovalBanners
        groups={groups}
        hasTrustedAccountAccess={hasTrustedAccountAccess}
        incomingApprovals={incomingApprovals}
        wsConnected={wsConnected}
      />
      <ConflictBanner
        groups={groups}
        onInspectConflict={(c) => onInspectConflict(c)}
      />
    </>
  );
}
