import { useEffect } from "react";
import { useAppStore } from "@/store";

/** Notices a lost device key, and asks the browser not to clear the storage it is kept in. */
export function useAccountKeyGuard(hasTrustedAccountAccess: boolean, accountKeyReady: boolean) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const isOnline = useAppStore((s) => s.isOnline);
  const checkAccountKey = useAppStore((s) => s.checkAccountKey);

  useEffect(() => {
    // Offline there is no way to sign in again, so the saved data stays readable until then.
    if (isOnline) void checkAccountKey();
  }, [currentUser?.id, tokens, accountKeyTrusted, isOnline, checkAccountKey]);

  const keepsKey = hasTrustedAccountAccess && accountKeyReady;
  useEffect(() => {
    const storage = navigator.storage;
    if (!keepsKey || !storage?.persist) return;
    storage
      .persisted()
      .then((kept) => kept || storage.persist())
      .catch(() => {});
  }, [keepsKey]);
}
