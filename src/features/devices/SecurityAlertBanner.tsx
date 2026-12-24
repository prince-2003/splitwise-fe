import { AnimatePresence, motion } from "motion/react";
import { useAppStore } from "@/store";
import {
  securityAlertMessage,
  useSecurityAlertsStore,
} from "@/lib/securityAlerts";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { SHEET_SPRING } from "@/components/motion";

/**
 * Persistent security warning (does not auto-dismiss) shown when a group owner
 * created a device-recovery link for the signed-in account, or a device signed in with its
 * recovery email.
 */
export function SecurityAlertBanner() {
  const currentUserId = useAppStore((s) => s.currentUser?.id);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const alerts = useSecurityAlertsStore((s) => s.alerts);
  const dismissAlert = useSecurityAlertsStore((s) => s.dismissAlert);

  const visible = currentUserId
    ? alerts.filter((a) => a.personId === currentUserId)
    : [];

  return (
    <AnimatePresence initial={false}>
      {visible.map((alert) => (
        <motion.div
          key={alert.id}
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.98 }}
          transition={SHEET_SPRING}
        >
          <Card
            variant="amber"
            padding="md"
            role="alert"
            className="space-y-3"
            data-testid="security-alert-banner"
          >
            <div className="flex items-start gap-2 text-on-amber-tint">
              <Icon name="warning" size={18} className="text-amber shrink-0 mt-0.5" />
              <p className="text-body-sm font-semibold">
                {securityAlertMessage(alert)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActiveNav("devices")}
              >
                Review devices
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => dismissAlert(alert.id)}
              >
                Dismiss
              </Button>
            </div>
          </Card>
        </motion.div>
      ))}
    </AnimatePresence>
  );
}
