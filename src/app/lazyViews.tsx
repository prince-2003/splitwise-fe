import { lazy } from "react";

export const ActivityView = lazy(() =>
  import("@/features/activity/ActivityView").then((m) => ({
    default: m.ActivityView,
  }))
);
export const AccountView = lazy(() =>
  import("@/features/account/AccountView").then((m) => ({
    default: m.AccountView,
  }))
);
export const DevicesVaultView = lazy(() =>
  import("@/features/devices/DevicesVaultView").then((m) => ({
    default: m.DevicesVaultView,
  }))
);
export const FriendsView = lazy(() =>
  import("@/features/friends/FriendsView").then((m) => ({
    default: m.FriendsView,
  }))
);
export const GroupLedgerView = lazy(() =>
  import("@/features/group/GroupLedgerView").then((m) => ({
    default: m.GroupLedgerView,
  }))
);
export const AddFriendModal = lazy(() =>
  import("@/features/modals/AddFriendModal").then((m) => ({
    default: m.AddFriendModal,
  }))
);
export const ConflictDetailModal = lazy(() =>
  import("@/features/modals/ConflictDetailModal").then((m) => ({
    default: m.ConflictDetailModal,
  }))
);
export const CreateGroupModal = lazy(() =>
  import("@/features/modals/CreateGroupModal").then((m) => ({
    default: m.CreateGroupModal,
  }))
);
export const DeleteAccountModal = lazy(() =>
  import("@/features/modals/DeleteAccountModal").then((m) => ({
    default: m.DeleteAccountModal,
  }))
);
export const ExpenseDetailModal = lazy(() =>
  import("@/features/modals/ExpenseDetailModal").then((m) => ({
    default: m.ExpenseDetailModal,
  }))
);
export const ExpenseFormModal = lazy(() =>
  import("@/features/modals/ExpenseFormModal").then((m) => ({
    default: m.ExpenseFormModal,
  }))
);
export const FriendDetailModal = lazy(() =>
  import("@/features/modals/FriendDetailModal").then((m) => ({
    default: m.FriendDetailModal,
  }))
);
export const GroupShareMembersModal = lazy(() =>
  import("@/features/modals/GroupShareMembersModal").then((m) => ({
    default: m.GroupShareMembersModal,
  }))
);
export const ExternalInviteGuardModal = lazy(() =>
  import("@/features/modals/IdentityModals").then((m) => ({
    default: m.ExternalInviteGuardModal,
  }))
);
export const IdentityModal = lazy(() =>
  import("@/features/modals/IdentityModals").then((m) => ({
    default: m.IdentityModal,
  }))
);
export const JoinGroupModal = lazy(() =>
  import("@/features/modals/IdentityModals").then((m) => ({
    default: m.JoinGroupModal,
  }))
);
export const RecoverMemberModal = lazy(() =>
  import("@/features/modals/RecoverMemberModal").then((m) => ({
    default: m.RecoverMemberModal,
  }))
);
export const SettleModal = lazy(() =>
  import("@/features/modals/SettleModal").then((m) => ({
    default: m.SettleModal,
  }))
);
export const ClaimInviteSheet = lazy(() =>
  import("@/features/onboarding/ClaimInviteSheet").then((m) => ({
    default: m.ClaimInviteSheet,
  }))
);
export const EmailVerificationSheet = lazy(() =>
  import("@/features/onboarding/EmailVerificationSheet").then((m) => ({
    default: m.EmailVerificationSheet,
  }))
);
export const DeviceVerifyView = lazy(() =>
  import("@/features/onboarding/DeviceVerifyView").then((m) => ({
    default: m.DeviceVerifyView,
  }))
);
export const InviteLandingView = lazy(() =>
  import("@/features/onboarding/InviteLandingView").then((m) => ({
    default: m.InviteLandingView,
  }))
);
export const OnboardingCarousel = lazy(() =>
  import("@/features/onboarding/OnboardingCarousel").then((m) => ({
    default: m.OnboardingCarousel,
  }))
);
export const WelcomeEntryView = lazy(() =>
  import("@/features/onboarding/WelcomeEntryView").then((m) => ({
    default: m.WelcomeEntryView,
  }))
);

export function RouteSuspenseFallback() {
  return <div className="min-h-screen bg-alabaster" aria-hidden="true" />;
}

export function WorkspaceSuspenseFallback() {
  return <div className="min-h-[40vh] bg-alabaster" aria-hidden="true" />;
}
