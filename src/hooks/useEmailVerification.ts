import { useQuery } from "@tanstack/react-query";
import { api, isEmailCodeUnsupported } from "@/core/apiClient";
import { generateNonce } from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { hasTrustedAccountToken, useAppStore } from "@/core/store";
import { useAccountKeyReady } from "@/hooks/useSplitrData";

export interface EmailVerificationState {
  emailVerified: boolean;
  emailVerifiedAt?: string | null;
  /** false when the backend predates email verification (404): show nothing. */
  available?: boolean;
}

/**
 * What the email-verification prompt should offer on this device:
 * - "verify": signed-in trusted account whose email isn't verified yet
 * - "upgrade": group-only device (claim / invite link) that can prove its email
 * - "none": verified, unavailable (old backend), unknown or signed out
 */
export type EmailPromptKind = "verify" | "upgrade" | "none";

export function useEmailVerification(): {
  kind: EmailPromptKind;
  verified: boolean;
  isLoading: boolean;
} {
  const currentUser = useAppStore((s) => s.currentUser);
  const accountKeyTrusted = useAppStore((s) => s.accountKeyTrusted);
  const tokens = useAppStore((s) => s.tokens);
  const isOnline = useAppStore((s) => s.isOnline);
  const pendingApproval = useAppStore((s) => s.pendingApprovalRequest);
  const accountKeyReady = useAccountKeyReady();
  const userId = currentUser?.id ?? "";
  const isTrusted = hasTrustedAccountToken(
    tokens,
    userId,
    accountKeyReady,
    accountKeyTrusted
  );

  // Explicit client: this also renders inside settings screens that are
  // exercised without a provider, and the app only has this one client.
  const query = useQuery<EmailVerificationState>(
    {
      queryKey: queryKeys.accountEmailVerification(userId || "__anon__"),
      enabled: !!userId && accountKeyReady && isTrusted && isOnline,
      staleTime: 5 * 60_000,
      queryFn: async () => {
        try {
          return await api.getMyEmailVerification(userId, generateNonce());
        } catch (err) {
          // Backend deployed before email verification existed: feature absent.
          if (isEmailCodeUnsupported(err)) {
            return { emailVerified: false, available: false };
          }
          throw err;
        }
      },
    },
    queryClient
  );

  if (!userId) return { kind: "none", verified: false, isLoading: false };

  if (isTrusted) {
    const data = query.data;
    const verified = data?.emailVerified === true;
    const kind: EmailPromptKind =
      data && data.available !== false && data.emailVerified === false
        ? "verify"
        : "none";
    return { kind, verified, isLoading: query.isLoading };
  }

  // Group-only keys (claim links, link joins) can upgrade by proving the email.
  const hasGroupOnlyKey =
    !pendingApproval &&
    Object.values(tokens).some(
      (t) =>
        t.personId === userId &&
        !!t.keyRegistered &&
        t.trustedForAccount === false
    );
  return {
    kind: hasGroupOnlyKey ? "upgrade" : "none",
    verified: false,
    isLoading: false,
  };
}
