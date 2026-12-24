import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { SECURITY_ALERT_EVENTS, type SecurityAlertEvent } from "@/contract";

interface AlertBase {
  id: string;
  /** Account the alert belongs to; hidden when a different account is signed in. */
  personId: string;
  receivedAt: string;
}

/** A group owner created a device-recovery link for this account (`group:member_recovery_issued`). */
export interface MemberRecoveryAlert extends AlertBase {
  kind: "member_recovery_issued";
  groupId: string;
  groupName?: string;
  issuedByName?: string;
}

/** A device signed in with the recovery email (`account:recovery_sign_in`). */
export interface RecoverySignInAlert extends AlertBase {
  kind: "recovery_sign_in";
  deviceLabel?: string;
}

/** Another way into the account was used or made (`account:security_alert`). */
export interface AccountAccessAlert extends AlertBase {
  kind: "security_alert";
  event: SecurityAlertEvent;
  deviceLabel?: string;
}

/**
 * Security alerts that must stay on screen until the user dismisses them
 * (unlike toasts, which auto-expire).
 */
export type SecurityAlert = MemberRecoveryAlert | RecoverySignInAlert | AccountAccessAlert;

export interface MemberRecoveryIssuedEvent {
  groupId: string;
  groupName?: string;
  issuedByName?: string;
}

interface SecurityAlertsState {
  alerts: SecurityAlert[];
  addMemberRecoveryAlert: (
    personId: string,
    event: MemberRecoveryIssuedEvent
  ) => void;
  addRecoverySignInAlert: (personId: string, deviceLabel?: string) => void;
  /** Ignores an event this version has no words for. */
  addAccountAccessAlert: (personId: string, event: unknown, deviceLabel?: unknown) => void;
  dismissAlert: (id: string) => void;
  clearAlertsFor: (personId: string) => void;
}

const MAX_ALERTS = 10;
const alertBase = (personId: string): AlertBase => ({
  id: `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  personId,
  receivedAt: new Date().toISOString(),
});
const clip = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

export const useSecurityAlertsStore = create<SecurityAlertsState>()(
  persist(
    (set) => ({
      alerts: [],
      addMemberRecoveryAlert: (personId, event) => {
        if (!personId || typeof event?.groupId !== "string" || !event.groupId) return;
        const alert: MemberRecoveryAlert = {
          ...alertBase(personId),
          kind: "member_recovery_issued",
          groupId: event.groupId,
          groupName: clip(event.groupName, 100),
          issuedByName: clip(event.issuedByName, 80),
        };
        set((s) => {
          // One live alert per group: a repeat replaces the older entry.
          const rest = s.alerts.filter(
            (a) =>
              !(
                a.kind === "member_recovery_issued" &&
                a.personId === personId &&
                a.groupId === alert.groupId
              )
          );
          return { alerts: [...rest, alert].slice(-MAX_ALERTS) };
        });
      },
      addRecoverySignInAlert: (personId, deviceLabel) => {
        const alert: RecoverySignInAlert = {
          ...alertBase(personId),
          kind: "recovery_sign_in",
          deviceLabel: clip(deviceLabel, 80),
        };
        set((s) => ({ alerts: [...s.alerts, alert].slice(-MAX_ALERTS) }));
      },
      addAccountAccessAlert: (personId, event, deviceLabel) => {
        const known = SECURITY_ALERT_EVENTS.find((e) => e === event);
        if (!known) return;
        const alert: AccountAccessAlert = {
          ...alertBase(personId),
          kind: "security_alert",
          event: known,
          deviceLabel: clip(deviceLabel, 80),
        };
        set((s) => ({ alerts: [...s.alerts, alert].slice(-MAX_ALERTS) }));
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

const ACCESS_COPY: Record<SecurityAlertEvent, (device: string) => string> = {
  passkey_sign_in: (device) => `${device} signed in with a passkey.`,
  backup_code_sign_in: (device) => `${device} signed in with a backup code.`,
  link_sign_in: (device) => `${device} signed in with a link or QR code from one of your devices.`,
  email_code_sign_in: (device) => `${device} signed in with a code from your email.`,
  passkey_added: () => "A passkey was added to your account.",
  backup_codes_created: () => "New backup codes were created for your account. Older ones no longer work.",
};

/** Banner copy. */
export function securityAlertMessage(alert: SecurityAlert): string {
  if (alert.kind === "recovery_sign_in") {
    return `${alert.deviceLabel || "A new device"} signed in with your recovery email. If this wasn't you, review your devices.`;
  }
  if (alert.kind === "security_alert") {
    return `${ACCESS_COPY[alert.event](alert.deviceLabel || "A new device")} If this wasn't you, review your devices, passkeys and backup codes.`;
  }
  const owner = alert.issuedByName || "A group owner";
  const group = alert.groupName ? ` in ${alert.groupName}` : "";
  return `${owner} created a recovery link for your account${group}. If this wasn't requested by you, review your devices.`;
}
