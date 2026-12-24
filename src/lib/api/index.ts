import { usersApi } from "@/lib/api/users";
import { groupsApi } from "@/lib/api/groups";
import { membersApi } from "@/lib/api/members";
import { expensesApi } from "@/lib/api/expenses";
import { settlementsApi } from "@/lib/api/settlements";
import { devicesApi } from "@/lib/api/devices";
import { authApi } from "@/lib/api/auth";
import { nudgesApi } from "@/lib/api/nudges";
import { templatesApi } from "@/lib/api/templates";
import { accountApi } from "@/lib/api/account";
import { emailVerificationApi } from "@/lib/api/emailVerification";
import { recoveryEmailApi } from "@/lib/api/recoveryEmail";

export { ApiError, isDeviceRevokedError, revokedReason, sanitizeApiMessage, unwrapPaginated } from "@/lib/api/http";
export type { PaginatedResponse } from "@/lib/api/http";
export type { EmailCodePurpose } from "@/lib/api/emailVerification";
export type { RecoveryAttempt } from "@/lib/api/recoveryEmail";
export * from "@/lib/api/emailErrors";
export * from "@/lib/api/types";
export type { AccountChange } from "@/lib/api/recoveryEmail";
export type { NewWayInProof } from "@/lib/api/auth";

export const api = {
  ...usersApi,
  ...groupsApi,
  ...membersApi,
  ...expensesApi,
  ...settlementsApi,
  ...devicesApi,
  ...authApi,
  ...nudgesApi,
  ...templatesApi,
  ...accountApi,
  ...emailVerificationApi,
  ...recoveryEmailApi,
};
