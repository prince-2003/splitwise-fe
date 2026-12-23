import { usersApi } from "@/core/api/users";
import { groupsApi } from "@/core/api/groups";
import { membersApi } from "@/core/api/members";
import { expensesApi } from "@/core/api/expenses";
import { settlementsApi } from "@/core/api/settlements";
import { devicesApi } from "@/core/api/devices";
import { authApi } from "@/core/api/auth";
import { nudgesApi } from "@/core/api/nudges";
import { templatesApi } from "@/core/api/templates";
import { accountApi } from "@/core/api/account";
import { emailVerificationApi } from "@/core/api/emailVerification";
import { recoveryEmailApi } from "@/core/api/recoveryEmail";

export { ApiError, isDeviceRevokedError, revokedReason, sanitizeApiMessage, unwrapPaginated } from "@/core/api/http";
export type { PaginatedResponse } from "@/core/api/http";
export type { EmailCodePurpose } from "@/core/api/emailVerification";
export type { RecoveryAttempt } from "@/core/api/recoveryEmail";
export * from "@/core/api/emailErrors";
export * from "@/core/api/types";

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
