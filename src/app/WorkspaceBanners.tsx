import type { ComponentProps } from "react";
import { ApprovalBanners } from "@/features/banners/ApprovalBanners";
import { ConflictBanner } from "@/features/banners/ConflictBanner";
import { EmailVerificationBanner } from "@/features/banners/EmailVerificationBanner";
import { SecurityAlertBanner } from "@/features/banners/SecurityAlertBanner";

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
