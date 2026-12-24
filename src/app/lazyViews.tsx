import { lazy } from "react";

export const ActivityView = lazy(() =>
  import("@/pages/activity/ActivityView").then((m) => ({
    default: m.ActivityView,
  }))
);
export const AccountView = lazy(() =>
  import("@/pages/account/AccountView").then((m) => ({
    default: m.AccountView,
  }))
);
export const DevicesVaultView = lazy(() =>
  import("@/pages/devices/DevicesVaultView").then((m) => ({
    default: m.DevicesVaultView,
  }))
);
export const FriendsView = lazy(() =>
  import("@/pages/friends/FriendsView").then((m) => ({
    default: m.FriendsView,
  }))
);
export const GroupLedgerView = lazy(() =>
  import("@/pages/group/GroupLedgerView").then((m) => ({
    default: m.GroupLedgerView,
  }))
);
export const AddFriendModal = lazy(() =>
  import("@/features/groups/AddFriendModal").then((m) => ({
    default: m.AddFriendModal,
  }))
);
export const ConflictDetailModal = lazy(() =>
  import("@/features/expenses/ConflictDetailModal").then((m) => ({
    default: m.ConflictDetailModal,
  }))
);
export const CreateGroupModal = lazy(() =>
  import("@/features/groups/CreateGroupModal").then((m) => ({
    default: m.CreateGroupModal,
  }))
);
export const PasskeyPrompt = lazy(() =>
  import("@/features/auth/PasskeyPrompt").then((m) => ({
    default: m.PasskeyPrompt,
  }))
);
export const DeleteAccountModal = lazy(() =>
  import("@/features/auth/DeleteAccountModal").then((m) => ({
    default: m.DeleteAccountModal,
  }))
);
export const ExpenseDetailModal = lazy(() =>
  import("@/features/expenses/ExpenseDetailModal").then((m) => ({
    default: m.ExpenseDetailModal,
  }))
);
export const ExpenseFormModal = lazy(() =>
  import("@/features/expenses/ExpenseFormModal").then((m) => ({
    default: m.ExpenseFormModal,
  }))
);
export const FriendDetailModal = lazy(() =>
  import("@/pages/friends/FriendDetailModal").then((m) => ({
    default: m.FriendDetailModal,
  }))
);
export const GroupShareMembersModal = lazy(() =>
  import("@/features/groups/GroupShareMembersModal").then((m) => ({
    default: m.GroupShareMembersModal,
  }))
);
export const ExternalInviteGuardModal = lazy(() =>
  import("@/features/account/IdentityModals").then((m) => ({
    default: m.ExternalInviteGuardModal,
  }))
);
export const IdentityModal = lazy(() =>
  import("@/features/account/IdentityModals").then((m) => ({
    default: m.IdentityModal,
  }))
);
export const JoinGroupModal = lazy(() =>
  import("@/features/account/IdentityModals").then((m) => ({
    default: m.JoinGroupModal,
  }))
);
export const RecoverMemberModal = lazy(() =>
  import("@/features/groups/RecoverMemberModal").then((m) => ({
    default: m.RecoverMemberModal,
  }))
);
export const SettleModal = lazy(() =>
  import("@/features/settlements/SettleModal").then((m) => ({
    default: m.SettleModal,
  }))
);
export const ClaimInviteSheet = lazy(() =>
  import("@/features/auth/ClaimInviteSheet").then((m) => ({
    default: m.ClaimInviteSheet,
  }))
);
export const EmailVerificationSheet = lazy(() =>
  import("@/features/auth/EmailVerificationSheet").then((m) => ({
    default: m.EmailVerificationSheet,
  }))
);
export const DeviceVerifyView = lazy(() =>
  import("@/features/auth/DeviceVerifyView").then((m) => ({
    default: m.DeviceVerifyView,
  }))
);
export const InviteLandingView = lazy(() =>
  import("@/features/auth/InviteLandingView").then((m) => ({
    default: m.InviteLandingView,
  }))
);
export const OnboardingCarousel = lazy(() =>
  import("@/features/auth/OnboardingCarousel").then((m) => ({
    default: m.OnboardingCarousel,
  }))
);
export const WelcomeEntryView = lazy(() =>
  import("@/features/auth/WelcomeEntryView").then((m) => ({
    default: m.WelcomeEntryView,
  }))
);

export function RouteSuspenseFallback() {
  return <div className="min-h-screen bg-alabaster" aria-hidden="true" />;
}

export function WorkspaceSuspenseFallback() {
  return <div className="min-h-[40vh] bg-alabaster" aria-hidden="true" />;
}
