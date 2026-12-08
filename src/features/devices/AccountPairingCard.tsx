import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { copyToClipboard } from "@/core/clipboard";
import { useAppStore } from "@/core/store";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";
import { QR_BG, QR_FG } from "@/ui/qrColors";

export function InfoToggleButton({
  open,
  onToggle,
  label,
  tone = "light",
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  tone?: "light" | "dark";
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={label}
      className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 ${
        tone === "dark"
          ? `focus-visible:outline-on-obsidian ${
              open
                ? "bg-light-secondary text-on-obsidian"
                : "text-warm-stone hover:text-on-obsidian hover:bg-light-secondary/70"
            }`
          : `focus-visible:outline-obsidian ${
              open
                ? "bg-light-surface-subtle text-light-on-surface"
                : "text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle"
            }`
      }`}
    >
      <Icon name="info" size={16} />
    </button>
  );
}

export function InfoDisclosure({
  open,
  tone = "light",
  children,
}: {
  open: boolean;
  tone?: "light" | "dark";
  children: ReactNode;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
          className={`rounded-lg px-3 py-2 text-body-sm border ${
            tone === "dark"
              ? "bg-light-secondary/70 border-on-obsidian/10 text-warm-stone"
              : "bg-light-surface-subtle border-warm-stone text-light-on-surface-muted"
          }`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export interface AccountPairingCardProps {
  refreshTrigger?: number;
}

export function AccountPairingCard({
  refreshTrigger = 0,
}: AccountPairingCardProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const fetchAccountPairingLink = useAppStore(
    (s) => s.fetchAccountPairingLink
  );
  const pushToast = useAppStore((s) => s.pushToast);
  const cancelAccountPairingLink = useAppStore(
    (s) => s.cancelAccountPairingLink
  );

  // The QR grants full account access to whoever scans it, so it is never
  // minted or shown until the user explicitly asks for it.
  const [shown, setShown] = useState(false);
  const [url, setUrl] = useState("");
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [infoOpen, setInfoOpen] = useState(false);

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const prevRefreshTriggerRef = useRef(refreshTrigger);

  // Is a usable link currently on screen? (read on unmount to cancel it)
  const liveLinkRef = useRef(false);
  liveLinkRef.current = shown && !!url && !!expiresAt && expiresAt > Date.now();
  const cancelRef = useRef(cancelAccountPairingLink);
  cancelRef.current = cancelAccountPairingLink;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Leaving the pairing screen kills the live link instead of leaving it
      // usable for the rest of its 5 minutes.
      if (liveLinkRef.current) void cancelRef.current();
    };
  }, []);

  const loadAccountLink = useCallback(
    async (forceRefresh = false, showToastOnError = forceRefresh) => {
      if (!currentUser) return;
      const reqId = ++requestIdRef.current;
      setLinkLoading(true);
      setLinkError("");
      setUrl("");
      setExpiresAt(null);
      setCopied(false);
      setSecondsLeft(300);

      try {
        const res = await fetchAccountPairingLink(forceRefresh);
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        setUrl(res.url);
        setExpiresAt(res.expiresAt);
        setSecondsLeft(
          Math.max(0, Math.ceil((res.expiresAt - Date.now()) / 1000))
        );
      } catch (err) {
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Could not create account pairing link.";
        setLinkError(msg);
        if (showToastOnError) {
          pushToast(msg, "error");
        }
      } finally {
        if (mountedRef.current && reqId === requestIdRef.current) {
          setLinkLoading(false);
        }
      }
    },
    [currentUser, fetchAccountPairingLink, pushToast]
  );

  const handleShow = () => {
    setShown(true);
    void loadAccountLink(true);
  };

  const handleHide = () => {
    requestIdRef.current += 1; // drop any in-flight response
    setShown(false);
    setUrl("");
    setExpiresAt(null);
    setLinkError("");
    setLinkLoading(false);
    setCopied(false);
    void cancelAccountPairingLink();
  };

  useEffect(() => {
    const prev = prevRefreshTriggerRef.current;
    prevRefreshTriggerRef.current = refreshTrigger;
    if (shown && refreshTrigger > 0 && refreshTrigger !== prev) {
      void loadAccountLink(true, false);
    }
  }, [refreshTrigger, loadAccountLink, shown]);

  useEffect(() => {
    if (!currentUser || !expiresAt) return;

    const countdown = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (expiresAt <= Date.now()) {
        // Expired links are not silently re-minted: the user taps again.
        window.clearInterval(countdown);
      }
    }, 1000);

    return () => {
      window.clearInterval(countdown);
    };
  }, [currentUser, expiresAt]);

  const handleCopy = async () => {
    if (!url) return;
    const ok = await copyToClipboard(url);
    if (!ok) {
      pushToast("Could not copy sign-in link", "error");
      return;
    }
    setCopied(true);
    pushToast("Sign-in link copied", "success");
    window.setTimeout(() => setCopied(false), 2500);
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <Card
      variant="obsidian"
      padding="lg"
      className="p-[clamp(0.875rem,3vw,1.25rem)] flex flex-col gap-[clamp(0.75rem,2.5vw,1rem)]"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-[clamp(0.5rem,2.2vw,0.875rem)]">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="text-title-md font-semibold text-on-obsidian">
              Sign in on another device
            </h2>
            <InfoToggleButton
              open={infoOpen}
              onToggle={() => setInfoOpen((prev) => !prev)}
              label="About device pairing"
              tone="dark"
            />
          </div>
          {shown && (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-3 py-1 rounded-full bg-light-secondary text-on-obsidian font-mono text-mono-sm tabular-mono">
              {secondsLeft > 0 ? `Expires in ${mins}:${secs}` : "Expired"}
            </span>
            <button
              type="button"
              onClick={() => void loadAccountLink(true)}
              disabled={linkLoading}
              aria-label="Regenerate pairing link"
              title="Regenerate pairing link"
              className="min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] rounded-full bg-light-secondary text-on-obsidian flex items-center justify-center hover:opacity-85 disabled:opacity-45 cursor-pointer transition-opacity shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              <Icon
                name="refresh"
                size={14}
                className={linkLoading ? "motion-safe:animate-spin" : ""}
              />
            </button>
            <button
              type="button"
              onClick={handleHide}
              aria-label="Hide QR and cancel link"
              title="Hide QR and cancel link"
              className="min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] rounded-full bg-light-secondary text-on-obsidian flex items-center justify-center hover:opacity-85 cursor-pointer transition-opacity shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
          )}
        </div>
        <InfoDisclosure open={infoOpen} tone="dark">
          Scan this QR on your phone or tablet for instant sign-in — no
          password needed. Anyone who scans it gets full access to your
          account, so only show it when you&apos;re pairing your own device.
          The link works once, for 5 minutes, and is cancelled when you hide
          it or leave this screen.
        </InfoDisclosure>
      </header>

      {!shown ? (
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <p className="text-body-sm text-warm-stone max-w-[34ch]">
            Show a one-time QR to sign in on your phone or another laptop.
            Don&apos;t show it on a screen share.
          </p>
          <button
            type="button"
            onClick={handleShow}
            className="min-h-[48px] px-5 rounded-full bg-on-obsidian text-obsidian text-label-lg font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
          >
            <Icon name="qr_code_2" size={18} />
            <span>Show QR code</span>
          </button>
        </div>
      ) : (
      <>
      <div className="flex justify-center py-1">
        {linkLoading ? (
          <div className="w-[clamp(132px,42vw,152px)] aspect-square rounded-lg bg-light-secondary flex items-center justify-center text-body-sm text-warm-stone">
            Generating QR...
          </div>
        ) : linkError || !url ? (
          <div className="w-[220px] max-w-full py-6 px-4 rounded-lg bg-light-secondary flex flex-col items-center justify-center gap-3 text-center">
            <span className="text-body-sm text-warm-stone">
              {linkError || "Pairing link unavailable"}
            </span>
            <button
              type="button"
              disabled={linkLoading}
              onClick={() => void loadAccountLink(true)}
              className="min-h-[44px] px-4 rounded-full bg-on-obsidian text-obsidian text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              <Icon name="refresh" size={14} />
              <span>Generate new</span>
            </button>
          </div>
        ) : secondsLeft === 0 ? (
          <div className="w-[220px] max-w-full py-6 px-4 rounded-lg bg-light-secondary flex flex-col items-center justify-center gap-3 text-center">
            <span className="text-body-sm text-warm-stone">Link expired</span>
            <button
              type="button"
              disabled={linkLoading}
              onClick={() => void loadAccountLink(true)}
              className="min-h-[44px] px-4 rounded-full bg-on-obsidian text-obsidian text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              <Icon name="refresh" size={14} />
              <span>Generate new</span>
            </button>
          </div>
        ) : (
          <div
            className="rounded-lg p-3 w-[clamp(132px,42vw,152px)]"
            style={{ backgroundColor: QR_BG }}
          >
            <QRCodeSVG
              value={url}
              size={152}
              className="w-full h-auto block"
              fgColor={QR_FG}
              bgColor={QR_BG}
            />
          </div>
        )}
      </div>

      <div className="min-h-[52px]">
        {linkLoading ? (
          <div className="min-h-[52px] rounded-full bg-light-secondary/60 flex items-center px-4 text-body-sm text-warm-stone/70">
            Preparing pairing link...
          </div>
        ) : url && secondsLeft > 0 ? (
          <div className="min-h-[52px] flex items-center gap-2 bg-light-secondary rounded-full py-1 pl-3.5 pr-1">
            <input
              type="text"
              readOnly
              value={url}
              aria-label="Account pairing link"
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-transparent rounded-full px-1.5 font-mono text-mono-sm text-on-obsidian focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian truncate"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[44px] px-4 rounded-full bg-on-obsidian text-obsidian text-label-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              <Icon name={copied ? "check" : "content_copy"} size={14} />
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        ) : null}
      </div>
      </>
      )}
    </Card>
  );
}
