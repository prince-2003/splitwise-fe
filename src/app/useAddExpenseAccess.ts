import { getActiveVerifiedToken, isTokenForUser, useAppStore } from "@/core/store";
import type { Group } from "@/core/types";

/** Whether the user may add an expense from the current screen, and why not. */
export function useAddExpenseAccess(groups: Group[]) {
  const { currentUser, tokens, activeNav, activeGroupId } = useAppStore();

  const verifiedEntry = getActiveVerifiedToken(groups, tokens, currentUser?.id);
  const verifiedGroupId = verifiedEntry?.[0] ?? null;

  const activeGroupObj = activeGroupId
    ? groups.find((g) => g.id === activeGroupId)
    : undefined;

  const canAddExpense =
    !!currentUser &&
    !!verifiedGroupId &&
    (activeNav !== "group" ||
      !!(
        activeGroupId &&
        !activeGroupObj?.archivedAt &&
        isTokenForUser(tokens[activeGroupId], currentUser.id, true)
      ));

  return { verifiedGroupId, activeGroupObj, canAddExpense };
}
