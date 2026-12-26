import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { copyToClipboard } from "@/lib/clipboard";
import { useAppStore } from "@/store";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { QR_BG, QR_FG } from "@/components/qrColors";

export interface AccountPairingCardProps {
  refreshTrigger?: number;
  /** Render as a row inside a settings list instead of a standalone card. */
  embedded?: boolean;
}

export function AccountPairingCard({
  refreshTrigger = 0,
  embedded = false,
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

  const body = (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-9 h-9 rounded-full bg-light-surface-subtle flex items-center justify-center shrink-0 text-light-on-surface">
          <Icon name="qr_code_2" size={18} />
        </span>
        <div className="min-w-0 flex-[1_1_10rem]">
          <h2 className="text-body-md font-semibold text-light-on-surface">
            Sign in on another device
          </h2>
          <p className="text-body-sm text-light-on-surface-muted mt-0.5">
            {shown
              ? "Works once, for 5 minutes. Anyone who scans it gets into your account."
              : "Show a one-time QR code. Don't show it on a screen share."}
          </p>
        </div>
        {!shown ? (
          <button
            type="button"
            onClick={handleShow}
            aria-label="Show QR code"
            className="ml-auto min-h-tap md:min-h-control px-3.5 rounded-full bg-light-surface-card border border-warm-stone text-light-on-surface text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-light-surface-subtle transition-colors shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
          >
            <span className="whitespace-nowrap">Show QR<span className="hidden sm:inline"> code</span></span>
          </button>
        ) : (
          <div className="ml-auto flex items-center gap-1 shrink-0">
            <span className="px-1 text-label-sm text-light-on-surface-muted">
              {secondsLeft > 0 ? `${mins}:${secs}` : "Expired"}
            </span>
            <button
              type="button"
              onClick={() => void loadAccountLink(true)}
              disabled={linkLoading}
              aria-label="Regenerate pairing link"
              title="Regenerate pairing link"
              className="min-h-tap min-w-tap md:min-h-control-sm md:min-w-control-sm rounded-full text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle flex items-center justify-center disabled:opacity-45 cursor-pointer transition-colors shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon
                name="refresh"
                size={15}
                className={linkLoading ? "motion-safe:animate-spin" : ""}
              />
            </button>
            <button
              type="button"
              onClick={handleHide}
              aria-label="Hide QR and cancel link"
              title="Hide QR and cancel link"
              className="min-h-tap min-w-tap md:min-h-control-sm md:min-w-control-sm rounded-full text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle flex items-center justify-center cursor-pointer transition-colors shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="close" size={15} />
            </button>
          </div>
        )}
      </div>

      {shown && (
      <>
      <div className="flex justify-center py-1">
        {linkLoading ? (
          <div className="w-[clamp(132px,42vw,152px)] aspect-square rounded-lg bg-light-surface-subtle flex items-center justify-center text-body-sm text-light-on-surface-muted">
            Generating QR...
          </div>
        ) : linkError || !url ? (
          <div className="w-[220px] max-w-full py-6 px-4 rounded-lg bg-light-surface-subtle flex flex-col items-center justify-center gap-3 text-center">
            <span className="text-body-sm text-light-on-surface-muted">
              {linkError || "Pairing link unavailable"}
            </span>
            <button
              type="button"
              disabled={linkLoading}
              onClick={() => void loadAccountLink(true)}
              className="min-h-tap px-4 rounded-full bg-obsidian text-on-obsidian text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="refresh" size={14} />
              <span>Generate new</span>
            </button>
          </div>
        ) : secondsLeft === 0 ? (
          <div className="w-[220px] max-w-full py-6 px-4 rounded-lg bg-light-surface-subtle flex flex-col items-center justify-center gap-3 text-center">
            <span className="text-body-sm text-light-on-surface-muted">Link expired</span>
            <button
              type="button"
              disabled={linkLoading}
              onClick={() => void loadAccountLink(true)}
              className="min-h-tap px-4 rounded-full bg-obsidian text-on-obsidian text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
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
              title="QR code to link a device"
              value={url}
              size={152}
              className="splitr-qr-reveal w-full h-auto block"
              fgColor={QR_FG}
              bgColor={QR_BG}
            />
          </div>
        )}
      </div>

      <div className="min-h-[52px]">
        {linkLoading ? (
          <div className="min-h-[52px] rounded-full bg-light-surface-subtle flex items-center px-4 text-body-sm text-light-on-surface-muted">
            Preparing pairing link...
          </div>
        ) : url && secondsLeft > 0 ? (
          <div className="min-h-[52px] flex items-center gap-2 bg-light-surface-subtle rounded-full py-1 pl-3.5 pr-1">
            <input
              type="text"
              readOnly
              value={url}
              aria-label="Account pairing link"
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-transparent rounded-full px-1.5 font-mono text-mono-sm text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian truncate"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-tap px-4 rounded-full bg-obsidian text-on-obsidian text-label-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name={copied ? "check" : "content_copy"} size={14} />
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        ) : null}
      </div>
      </>
      )}
    </>
  );

  if (embedded) {
    return <div className="px-4 py-3.5 space-y-3">{body}</div>;
  }
  return (
    <Card variant="elevated" padding="md" className="space-y-3">
      {body}
    </Card>
  );
}
