import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Security alerts that must stay on screen until the user dismisses them
 * (unlike toasts, which auto-expire). Currently: a group owner created a
 * device-recovery link for this account (`group:member_recovery_issued`).
 */
export interface MemberRecoveryAlert {
  id: string;
  kind: "member_recovery_issued";
  /** Account the alert belongs to; hidden when a different account is signed in. */
  personId: string;
  groupId: string;
  groupName?: string;
  issuedByName?: string;
  receivedAt: string;
}

export interface MemberRecoveryIssuedEvent {
  groupId: string;
  groupName?: string;
  issuedByName?: string;
}

interface SecurityAlertsState {
  alerts: MemberRecoveryAlert[];
  addMemberRecoveryAlert: (
    personId: string,
    event: MemberRecoveryIssuedEvent
  ) => void;
  dismissAlert: (id: string) => void;
  clearAlertsFor: (personId: string) => void;
}

const MAX_ALERTS = 10;
const clip = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

export const useSecurityAlertsStore = create<SecurityAlertsState>()(
  persist(
    (set) => ({
      alerts: [],
      addMemberRecoveryAlert: (personId, event) => {
        if (!personId || typeof event?.groupId !== "string" || !event.groupId) return;
        const alert: MemberRecoveryAlert = {
          id: `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          kind: "member_recovery_issued",
          personId,
          groupId: event.groupId,
          groupName: clip(event.groupName, 100),
          issuedByName: clip(event.issuedByName, 80),
          receivedAt: new Date().toISOString(),
        };
        set((s) => {
          // One live alert per group: a repeat replaces the older entry.
          const rest = s.alerts.filter(
            (a) => !(a.personId === personId && a.groupId === alert.groupId)
          );
          return { alerts: [...rest, alert].slice(-MAX_ALERTS) };
        });
      },
      dismissAlert: (id) =>
        set((s) => ({ alerts: s.alerts.filter((a) => a.id !== id) })),
      clearAlertsFor: (personId) =>
        set((s) => ({ alerts: s.alerts.filter((a) => a.personId !== personId) })),
    }),
    {
      name: "splitr-security-alerts",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ alerts: state.alerts }),
    }
  )
);

/** Banner copy for an owner-issued recovery link. */
export function memberRecoveryAlertMessage(alert: MemberRecoveryAlert): string {
  const owner = alert.issuedByName || "A group owner";
  const group = alert.groupName ? ` in ${alert.groupName}` : "";
  return `${owner} created a recovery link for your account${group}. If this wasn't requested by you, review your devices.`;
}
