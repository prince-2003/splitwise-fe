export const queryKeys = {
  userGroups: (userId: string) => ["user", userId, "groups"] as const,
  userNudges: (personId: string) => ["user", personId, "nudges"] as const,
  groupDetail: (groupId: string) => ["group", groupId, "detail"] as const,
  groupExpenses: (groupId: string) => ["group", groupId, "expenses"] as const,
  groupBalances: (groupId: string) => ["group", groupId, "balances"] as const,
  groupSettlements: (groupId: string) => ["group", groupId, "settlements"] as const,
  groupSettlementsHistory: (groupId: string) =>
    ["group", groupId, "settlementsHistory"] as const,
  groupTemplates: (groupId: string) => ["group", groupId, "templates"] as const,
  groupInvite: (groupId: string) => ["group", groupId, "invite"] as const,
  groupDevices: (groupId: string) => ["group", groupId, "devices"] as const,
  accountDevices: (userId: string) => ["account", userId, "devices"] as const,
  accountApprovals: (userId: string) => ["account", userId, "approvals"] as const,
  accountEmailVerification: (userId: string) =>
    ["account", userId, "emailVerification"] as const,
  accountPasskeys: (userId: string) => ["account", userId, "passkeys"] as const,
  accountRecoveryCodes: (userId: string) =>
    ["account", userId, "recoveryCodes"] as const,
  accountRecoveryEmail: (userId: string) =>
    ["account", userId, "recoveryEmail"] as const,
};
