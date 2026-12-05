import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import {
  getAccountKeyKid,
  getCurrentGroupKeyKid,
} from "@/core/deviceAuth";
import { formatShortDate } from "@/core/ledger";
import { queryClient } from "@/core/queryClient";
import { queryKeys } from "@/core/queryKeys";
import { getActiveVerifiedToken, useAppStore } from "@/core/store";
import type { Group, LinkedDevice } from "@/core/types";
import { SecurityRecoverySections } from "@/features/devices/SecurityRecoverySections";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmAction } from "@/ui/ConfirmAction";
import { Icon } from "@/ui/Icon";
import { LedgerSkeletonRows } from "@/ui/Skeleton";
import { LIST_SPRING, SNAPPY_SPRING, staggerDelay } from "@/ui/motion";

export interface DevicesVaultViewProps {
  hasTrustedAccountAccess: boolean;
  devices: LinkedDevice[];
  loading: boolean;
  fetching?: boolean;
  pairingRefreshKey?: number;
  onRefreshDevices?: () => void | Promise<unknown>;
  groups?: Group[];
}

type ExtendedDevice = LinkedDevice & {
  legacyKid?: string;
  groupCount?: number;
};

function InfoToggleButton({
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

function InfoDisclosure({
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
              ? "bg-light-secondary/70 border-white/10 text-warm-stone"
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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadAccountLink = useCallback(
    async (forceRefresh = false, showToastOnError = forceRefresh) => {
      if (!currentUser) return;
      const reqId = ++requestIdRef.current;
      const cache = useAppStore.getState().accountPairingCache;
      const hasValidCache =
        !forceRefresh &&
        !!cache &&
        cache.userId === currentUser.id &&
        cache.expiresAt - Date.now() > 1000;

      if (hasValidCache) {
        setUrl(cache.url);
        setExpiresAt(cache.expiresAt);
        setSecondsLeft(
          Math.max(0, Math.ceil((cache.expiresAt - Date.now()) / 1000))
        );
        setLinkError("");
        setLinkLoading(false);
      } else {
        setLinkLoading(true);
        setLinkError("");
        setUrl("");
        setExpiresAt(null);
        setCopied(false);
        setSecondsLeft(300);
      }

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

  useEffect(() => {
    if (!currentUser?.id) return;
    void loadAccountLink(false, false);
  }, [currentUser?.id, loadAccountLink]);

  useEffect(() => {
    const prev = prevRefreshTriggerRef.current;
    prevRefreshTriggerRef.current = refreshTrigger;
    if (refreshTrigger > 0 && refreshTrigger !== prev) {
      void loadAccountLink(true, false);
    }
  }, [refreshTrigger, loadAccountLink]);

  useEffect(() => {
    if (!currentUser || !expiresAt) return;

    const countdown = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (expiresAt <= Date.now()) {
        window.clearInterval(countdown);
        void loadAccountLink(true, false);
      }
    }, 1000);

    return () => {
      window.clearInterval(countdown);
    };
  }, [currentUser, expiresAt, loadAccountLink]);

  const handleCopy = async () => {
    if (!url || !navigator.clipboard) return;
    await navigator.clipboard.writeText(url);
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
          <div className="flex items-center gap-1.5 shrink-0">
            <motion.span
              key={secondsLeft <= 10 ? secondsLeft : "steady"}
              initial={
                secondsLeft > 0 && secondsLeft <= 10
                  ? { scale: 1.06, opacity: 0.75 }
                  : false
              }
              animate={{ scale: 1, opacity: 1 }}
              transition={SNAPPY_SPRING}
              className="px-3 py-1 rounded-full bg-light-secondary text-on-obsidian font-mono text-mono-sm tabular-mono"
            >
              {secondsLeft > 0 ? `Expires in ${mins}:${secs}` : "Expired"}
            </motion.span>
            <button
              type="button"
              onClick={() => void loadAccountLink(true)}
              disabled={linkLoading}
              aria-label="Regenerate pairing link"
              title="Regenerate pairing link"
              className="min-h-[36px] min-w-[36px] rounded-full bg-light-secondary text-on-obsidian flex items-center justify-center hover:opacity-85 disabled:opacity-45 cursor-pointer transition-opacity shrink-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-obsidian"
            >
              <Icon
                name="refresh"
                size={14}
                className={linkLoading ? "animate-spin" : ""}
              />
            </button>
          </div>
        </div>
        <InfoDisclosure open={infoOpen} tone="dark">
          Scan this QR on your phone or tablet for instant sign-in — no
          password needed.
        </InfoDisclosure>
      </header>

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
          <div className="bg-on-obsidian rounded-lg p-3 w-[clamp(132px,42vw,152px)]">
            <QRCodeSVG
              value={url}
              size={152}
              className="w-full h-auto block"
              fgColor="#121316"
              bgColor="#FFFFFF"
            />
          </div>
        )}
      </div>

      {url && secondsLeft > 0 && (
        <div className="flex items-center gap-2 bg-light-secondary rounded-full py-1 pl-3.5 pr-1">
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
      )}
    </Card>
  );
}

export function DevicesVaultView({
  hasTrustedAccountAccess,
  devices,
  loading,
  fetching = false,
  pairingRefreshKey = 0,
  onRefreshDevices,
  groups = [],
}: DevicesVaultViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const tokens = useAppStore((s) => s.tokens);
  const revokeAccountDevice = useAppStore((s) => s.revokeAccountDevice);
  const pushToast = useAppStore((s) => s.pushToast);

  const [currentKid, setCurrentKid] = useState<string | null>(null);
  const [revokingKid, setRevokingKid] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [devicesInfoOpen, setDevicesInfoOpen] = useState(false);

  const isRefreshing = refreshing || fetching;

  useEffect(() => {
    if (!hasTrustedAccountAccess || !currentUser) return;

    let active = true;
    getAccountKeyKid().then((accKid) => {
      if (accKid) {
        if (active) setCurrentKid(accKid);
        return;
      }
      const proofEntry = getActiveVerifiedToken(groups, tokens, currentUser.id);
      if (proofEntry) {
        getCurrentGroupKeyKid(proofEntry[0]).then((kid) => {
          if (active) setCurrentKid(kid);
        });
      }
    });

    return () => {
      active = false;
    };
  }, [hasTrustedAccountAccess, currentUser, groups, tokens]);

  // Strict guard: never call fetchAccountDevices or generateAccountLinkUrl on untrusted / group-only browsers
  if (!hasTrustedAccountAccess) {
    return (
      <div className="space-y-4">
        <header>
          <h1 className="text-headline-lg font-bold text-light-on-surface">
            Trusted Devices
          </h1>
        </header>
        <Card variant="elevated" padding="lg" className="py-10 px-5 text-center space-y-3">
          <div className="w-11 h-11 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center mx-auto text-light-on-surface-muted">
            <Icon name="lock" size={20} />
          </div>
          <p className="text-title-md font-semibold text-light-on-surface max-w-md mx-auto">
            Confirm this device from one of your other signed-in devices to
            manage your trusted devices and security.
          </p>
        </Card>
      </div>
    );
  }

  const handleRefresh = async () => {
    if (!onRefreshDevices || isRefreshing) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      pushToast("You are offline — connect to refresh devices", "info");
      return;
    }
    setRefreshing(true);
    try {
      await Promise.all([
        onRefreshDevices(),
        currentUser?.id
          ? queryClient.invalidateQueries({
              queryKey: queryKeys.accountPasskeys(currentUser.id),
              exact: true,
            })
          : Promise.resolve(),
        currentUser?.id
          ? queryClient.invalidateQueries({
              queryKey: queryKeys.accountRecoveryCodes(currentUser.id),
              exact: true,
            })
          : Promise.resolve(),
      ]);
      pushToast("Linked devices refreshed", "info");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not refresh devices",
        "error"
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleRevoke = async (kid: string) => {
    setRevokingKid(kid);
    try {
      await revokeAccountDevice(kid);
      await onRefreshDevices?.();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not revoke device",
        "error"
      );
    } finally {
      setRevokingKid(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <h1 className="text-headline-lg font-bold text-light-on-surface min-w-0 truncate">
              Trusted Devices (
              <span className="tabular-mono">{devices.length}/5</span>)
            </h1>
            <InfoToggleButton
              open={devicesInfoOpen}
              onToggle={() => setDevicesInfoOpen((prev) => !prev)}
              label="About trusted devices"
            />
          </div>

          {onRefreshDevices && (
            <Button
              variant="secondary"
              size="sm"
              loading={isRefreshing}
              loadingText="Refreshing..."
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              className="shrink-0 !min-h-[36px] !px-3"
            >
              <Icon
                name="refresh"
                size={15}
                className={isRefreshing ? "animate-spin" : ""}
              />
              <span>Refresh</span>
            </Button>
          )}
        </div>
        <InfoDisclosure open={devicesInfoOpen}>
          Account protected • Browsers and phones signed in to your Splitr
        </InfoDisclosure>
      </header>

      {/* Mobile-only Obsidian "Link Another Device" Card (< 768px); desktop lives in RightInspector */}
      <div className="md:hidden">
        <AccountPairingCard refreshTrigger={pairingRefreshKey} />
      </div>

      {/* Linked Devices List */}
      <section aria-label="Linked Devices List" className="space-y-3">

        {loading && devices.length === 0 ? (
          <LedgerSkeletonRows count={2} />
        ) : devices.length === 0 ? (
          <Card variant="elevated" padding="lg" className="py-8 text-center">
            <p className="text-body-sm text-light-on-surface-muted">
              No linked devices found.
            </p>
          </Card>
        ) : (
          <Card
            variant="elevated"
            padding="none"
            className="divide-y divide-warm-stone overflow-hidden"
          >
            <AnimatePresence initial={false}>
              {devices.map((rawDevice, idx) => {
                const d = rawDevice as ExtendedDevice;
                const isCurrent =
                  !!currentKid &&
                  (currentKid === d.kid || currentKid === d.legacyKid);

                const subtitleParts: string[] = [];
                if (typeof d.groupCount === "number" && d.groupCount > 0) {
                  subtitleParts.push(
                    `${d.groupCount} ${d.groupCount === 1 ? "group" : "groups"}`
                  );
                }
                if (d.addedAt) {
                  subtitleParts.push(formatShortDate(d.addedAt));
                }

                return (
                  <motion.div
                    key={d.kid}
                    initial={idx < 6 ? { opacity: 0, y: 8 } : false}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition:
                        idx < 6
                          ? { ...LIST_SPRING, delay: staggerDelay(idx) }
                          : { duration: 0 },
                    }}
                    exit={{
                      opacity: 0,
                      scale: 0.97,
                      transition: { duration: 0.15 },
                    }}
                  >
                    <div className="p-[clamp(0.875rem,3vw,1.25rem)] flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 flex-1 min-w-0">
                        <div className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-alabaster border border-warm-stone flex items-center justify-center shrink-0">
                          <Icon
                            name="devices"
                            size={20}
                            className="text-light-on-surface"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-title-md font-semibold text-light-on-surface min-w-0 flex-1 truncate">
                              {d.label}
                            </p>
                            {isCurrent && (
                              <Badge
                                variant="emerald"
                                size="sm"
                                className="shrink-0"
                              >
                                This device
                              </Badge>
                            )}
                          </div>
                          <p
                            className={`text-body-sm truncate ${
                              isCurrent
                                ? "text-light-success"
                                : "text-light-on-surface-muted"
                            }`}
                          >
                            {isCurrent
                              ? subtitleParts.length > 0
                                ? `Active now • ${subtitleParts.join(" • ")}`
                                : "Active now"
                              : subtitleParts.length > 0
                                ? subtitleParts.join(" • ")
                                : "Signed-in browser"}
                          </p>
                        </div>
                      </div>

                      {!isCurrent && (
                        <div className="shrink-0">
                          <ConfirmAction
                            compact
                            idleLabel="Remove"
                            confirmLabel="Confirm"
                            cancelLabel="Cancel"
                            busyLabel="Removing..."
                            variant="danger"
                            busy={revokingKid === d.kid}
                            ariaLabel={`Remove ${d.label}`}
                            onConfirm={() => handleRevoke(d.kid)}
                          />
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </Card>
        )}
      </section>

      <SecurityRecoverySections
        hasTrustedAccountAccess={hasTrustedAccountAccess}
      />
    </div>
  );
}
