import { useQuery } from "@tanstack/react-query";
import { api } from "@/core/apiClient";
import { generateNonce } from "@/core/deviceAuth";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { useAppStore } from "@/core/store";
import { IncomingApprovalCard } from "@/features/banners/IncomingApprovalCard";
import { Card } from "@/ui/Card";

/**
 * "Pending sign-in requests" on the Devices page: GET /users/device-auth/pending
 * (label, time, expiry), each with the usual code-entry approve / deny.
 */
export function PendingSignInRequests() {
  const userId = useAppStore((s) => s.currentUser?.id ?? "");
  const isOnline = useAppStore((s) => s.isOnline);
  // Same key as the in-app approval banners, so both stay in sync.
  const query = useQuery(
    {
      queryKey: queryKeys.accountApprovals(userId || "__anon__"),
      enabled: !!userId && isOnline,
      queryFn: () => api.listPendingDeviceApprovals(userId, generateNonce()),
      refetchInterval: 15_000,
    },
    queryClient
  );
  const requests = query.data ?? [];

  return (
    <section aria-labelledby="pending-signins-heading" className="space-y-2.5">
      <h2
        id="pending-signins-heading"
        className="text-headline-md font-semibold text-light-on-surface"
      >
        Pending sign-in requests
      </h2>
      {requests.length === 0 ? (
        <Card variant="elevated" padding="md" className="p-4">
          <p className="text-body-sm text-light-on-surface-muted">
            {query.isLoading
              ? "Checking for sign-in requests..."
              : "No one is waiting to sign in. When a new device asks to join your account, it shows up here."}
          </p>
        </Card>
      ) : (
        <div className="space-y-2">
          {requests.map((req) => (
            <IncomingApprovalCard key={req._id} req={req} />
          ))}
        </div>
      )}
    </section>
  );
}
