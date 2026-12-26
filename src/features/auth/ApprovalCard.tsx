import { useState } from "react";
import { motion } from "motion/react";
import { useAppStore } from "@/store";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";

/** The code to enter on a signed-in device, once those devices have been asked. */
export function ApprovalCard({ asking = false }: { asking?: boolean }) {
  const isOnline = useAppStore((s) => s.isOnline);
  const request = useAppStore((s) => s.pendingApprovalRequest);
  const status = useAppStore((s) => s.approvalStatus);
  const resendOutgoingApproval = useAppStore((s) => s.resendOutgoingApproval);
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (sending) return;
    setSending(true);
    try {
      await resendOutgoingApproval();
    } finally {
      setSending(false);
    }
  };

  // Not asked yet, or the request could not be sent: asking alerts the user's devices, so it takes a tap.
  if (!request && !status) {
    return (
      <Button
        type="button"
        variant="primary"
        loading={sending || asking}
        loadingText="Asking your devices..."
        disabled={!isOnline || sending || asking}
        onClick={() => void send()}
        className="w-full min-h-tap-lg"
      >
        <Icon name="devices" size={16} />
        <span>Ask my devices</span>
      </Button>
    );
  }

  const code = request?.code.replace(/\s+/g, "").toUpperCase() ?? "";
  const waiting = isOnline && status === "waiting";
  const statusText = !isOnline
    ? "You're offline."
    : status === "expired"
      ? "Code expired."
      : status === "denied"
        ? "Request denied."
        : status === "no_device"
          ? "No signed-in device found."
          : "Waiting for approval…";

  return (
    <Card variant="obsidian" padding="lg" className="p-4 sm:p-6 flex flex-col gap-5">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="relative inline-flex items-center justify-center w-6 h-6 shrink-0">
            {waiting && (
              <>
                <span aria-hidden="true" className="splitr-radar-ring absolute inset-0 rounded-full border-2 border-on-obsidian" />
                <span aria-hidden="true" className="splitr-radar-ring [animation-delay:500ms] absolute inset-0 rounded-full border border-on-obsidian" />
              </>
            )}
            <Icon name="verified_user" size={20} className="text-on-obsidian" />
          </span>
          <span className="text-label-sm font-semibold text-warm-stone">Approval code</span>
        </div>
        {(status === "expired" || status === "denied") && (
          <Badge variant={status === "denied" ? "coral" : "amber"} size="sm">
            {status === "expired" ? "Expired" : "Denied"}
          </Badge>
        )}
      </header>

      <div className="bg-light-secondary rounded-lg py-6 px-4 flex items-center justify-center">
        {code.length === 6 ? (
          <span key={code} className="flex gap-1.5 select-all" role="text" aria-label={`${code.slice(0, 3)} ${code.slice(3)}`}>
            {code.split("").map((char, i) => (
              <motion.span
                key={i}
                aria-hidden="true"
                initial={{ opacity: 0, y: 7, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 460, damping: 26, delay: i * 0.045 }}
                className={`w-9 h-12 sm:w-11 sm:h-14 rounded-lg bg-obsidian font-mono text-mono-lg font-bold text-on-obsidian flex items-center justify-center ${i === 2 ? "mr-2" : ""}`}
              >
                {char}
              </motion.span>
            ))}
          </span>
        ) : (
          <span className="font-mono text-mono-xl font-bold text-on-obsidian tracking-widest select-all">
            {code || "••• •••"}
          </span>
        )}
      </div>

      <div className="min-h-control flex items-center justify-center gap-2" role="status" aria-live="polite">
        {waiting && (
          <span
            className="w-2 h-2 rounded-full bg-amber shrink-0 animate-pulse motion-reduce:animate-none"
            aria-hidden="true"
          />
        )}
        <span className={`text-body-sm ${status === "denied" ? "text-coral-tint" : "text-warm-stone"}`}>
          {statusText}
        </span>
      </div>

      <footer className="flex items-center justify-center pt-3 border-t border-light-secondary">
        <button
          type="button"
          onClick={() => void send()}
          disabled={!isOnline || sending}
          className="min-h-tap-lg px-2 rounded-md text-label-lg font-semibold text-on-obsidian underline decoration-warm-stone underline-offset-4 hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
        >
          {sending ? "Sending..." : "Resend"}
        </button>
      </footer>
    </Card>
  );
}
