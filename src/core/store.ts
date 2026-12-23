// Barrel: the store lives in src/core/store/ (one Zustand slice per concern).
export {
  useAppStore,
  inferCategory,
  purgeForeignSessionTokens,
  isTokenForUser,
  hasTrustedAccountToken,
  getActiveVerifiedToken,
  PAIRING_LINK_TTL_MS,
  RENAME_REQUIRES_TRUSTED_DEVICE_MESSAGE,
  removedDeviceMessage,
} from "@/core/store/index";
export type {
  AppStore,
  ApprovalStatus,
  IncomingApproval,
  NavSection,
  PendingApproval,
  SignOutOptions,
} from "@/core/store/index";
