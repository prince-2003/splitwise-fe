import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, isDeviceRevokedError, revokedReason } from "@/core/apiClient";
import { generateNonce } from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { hasTrustedAccountToken, useAppStore } from "@/core/store";
import { useAccountKeyReady } from "@/hooks/useSplitrData";

/** One signed read of the account's sign-in settings, from a trusted device only. */
function useTrustedAccountQuery<T>(
  enabled: boolean,
  queryKey: (userId: string) => readonly unknown[],
  read: (userId: string) => Promise<T>
) {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const tokens = useAppStore((s) => s.tokens);
  const accountKeyReady = useAccountKeyReady();
  const userId = currentUser?.id ?? "";
  const isTrusted = hasTrustedAccountToken(
    tokens,
    userId,
    accountKeyReady,
    accountKeyTrusted
  );

  const query = useQuery(
    {
      queryKey: queryKey(userId || "__anon__"),
      enabled: enabled && !!userId && accountKeyReady && isTrusted,
      queryFn: () => read(userId),
    },
    queryClient
  );

  useEffect(() => {
    if (
      isTrusted &&
      isDeviceRevokedError(query.error)
    ) {
      void useAppStore
        .getState()
        .handleDeviceRevoked(undefined, true, revokedReason(query.error));
    }
  }, [isTrusted, query.error]);

  return query;
}

export const useAccountPasskeysQuery = (enabled: boolean) =>
  useTrustedAccountQuery(enabled, queryKeys.accountPasskeys, (id) =>
    api.listPasskeys(id, generateNonce())
  );

export const useAccountRecoveryCodesStatusQuery = (enabled: boolean) =>
  useTrustedAccountQuery(enabled, queryKeys.accountRecoveryCodes, (id) =>
    api.getRecoveryCodesStatus(id, generateNonce())
  );

export const useAccountRecoveryEmailQuery = (enabled: boolean) =>
  useTrustedAccountQuery(enabled, queryKeys.accountRecoveryEmail, (id) =>
    api.getRecoveryEmail(id, generateNonce())
  );
