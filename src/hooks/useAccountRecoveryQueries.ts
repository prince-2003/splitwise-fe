import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, isDeviceRevokedError, revokedReason } from "@/core/apiClient";
import { generateNonce } from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { hasTrustedAccountToken, useAppStore } from "@/core/store";
import { useAccountKeyReady } from "@/hooks/useSplitrData";

export function useAccountPasskeysQuery(enabled: boolean) {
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
      queryKey: queryKeys.accountPasskeys(userId || "__anon__"),
      enabled: enabled && !!userId && accountKeyReady && isTrusted,
      queryFn: () => api.listPasskeys(userId, generateNonce()),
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

export function useAccountRecoveryCodesStatusQuery(enabled: boolean) {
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
      queryKey: queryKeys.accountRecoveryCodes(userId || "__anon__"),
      enabled: enabled && !!userId && accountKeyReady && isTrusted,
      queryFn: () => api.getRecoveryCodesStatus(userId, generateNonce()),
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
