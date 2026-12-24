import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, isDeviceRevokedError } from "@/lib/api";
import { generateNonce } from "@/lib/deviceAuth";
import { queryClient } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { hasTrustedAccountToken, useAppStore } from "@/store";
import { useAccountKeyReady } from "@/lib/useSplitrData";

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
        .handleKeyRejected(query.error);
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

export interface WaysBack {
  passkeys: number;
  /**
   * Ways to sign in without this device: a synced passkey, backup codes, a recovery email. The same
   * rule as the server's `oneMoreStep`: a passkey that stays on one device does not count.
   */
  count: number;
}

/** Undefined until all of it is known. */
export function useWaysBack(enabled: boolean): WaysBack | undefined {
  const passkeys = useAccountPasskeysQuery(enabled).data;
  const codes = useAccountRecoveryCodesStatusQuery(enabled).data;
  const recoveryEmail = useAccountRecoveryEmailQuery(enabled).data;
  if (!passkeys || !codes || !recoveryEmail) return undefined;
  return {
    passkeys: passkeys.count,
    count: [
      passkeys.passkeys.some((p) => p.backedUp),
      codes.remainingCount > 0,
      !!recoveryEmail.maskedEmail,
    ].filter(Boolean).length,
  };
}
