import { useEffect } from "react";
import type { RawGroupDetail, RawUserGroup } from "@/lib/api";
import { useAppStore } from "@/store";
import type { Person } from "@/domain/types";

/** Picks up the signed-in user's UPI ID from their member records on other devices. */
export function useSyncOwnUpi(
  currentUser: Person | null,
  userGroups: RawUserGroup[] | undefined,
  activeDetail: RawGroupDetail | undefined
) {
  // Hydrate currentUser.upiId from authenticated group member records across devices
  useEffect(() => {
    if (!currentUser?.id) return;
    const sources = [
      ...(userGroups ?? []),
      ...(activeDetail ? [activeDetail] : []),
    ];
    for (const grp of sources) {
      const meMember = grp.members.find((m) => m._id === currentUser.id);
      if (meMember && meMember.upiId !== undefined) {
        if ((currentUser.upiId ?? null) !== (meMember.upiId ?? null)) {
          useAppStore.setState((s) =>
            s.currentUser && s.currentUser.id === currentUser.id
              ? {
                  currentUser: {
                    ...s.currentUser,
                    upiId: meMember.upiId ?? null,
                  },
                }
              : {}
          );
        }
        break;
      }
    }
  }, [
    currentUser?.id,
    currentUser?.upiId,
    userGroups,
    activeDetail,
  ]);
}
