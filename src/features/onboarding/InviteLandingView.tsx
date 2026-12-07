import { useEffect, useState, type FormEvent } from "react";
import { useAppStore } from "@/core/store";
import { Badge } from "@/ui/Badge";
import { BrandLogo } from "@/ui/BrandLogo";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon, type IconName } from "@/ui/Icon";

export interface InviteLandingViewProps {
  groupId: string;
  groupName?: string;
  groupCategory?: string;
  memberCount?: number;
  inviterName?: string;
  onPreviewViewOnly?: () => void;
  onUseRecoveryLink?: () => void;
  onJoined?: () => void;
}

function getInviteCategoryIcon(category?: string): IconName {
  const c = (category || "").toLowerCase();
  if (["trip", "travel", "vacation"].includes(c)) return "flight";
  if (["rent", "apartment", "house", "home"].includes(c)) return "home";
  if (["stay", "hotel"].includes(c)) return "bed";
  if (["food", "restaurant", "dinner"].includes(c)) return "restaurant";
  if (["groceries"].includes(c)) return "shopping_cart";
  if (["utilities", "bills"].includes(c)) return "bolt";
  if (["entertainment", "movie"].includes(c)) return "movie";
  return "group";
}

export function InviteLandingView({
  groupId,
  groupName = "Shared group",
  groupCategory = "trip",
  memberCount,
  inviterName,
  onPreviewViewOnly,
  onUseRecoveryLink,
  onJoined,
}: InviteLandingViewProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const joinGroupViaInvite = useAppStore((s) => s.joinGroupViaInvite);
  const setActiveNav = useAppStore((s) => s.setActiveNav);

  const [name, setName] = useState(currentUser?.name ?? "");
  const [email, setEmail] = useState(currentUser?.email ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    setName(currentUser?.name ?? "");
    setEmail(currentUser?.email ?? "");
  }, [groupId, currentUser]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError("Name and email address are required.");
      return;
    }
    setSubmitting(true);
    try {
      await joinGroupViaInvite(groupId, trimmedName, trimmedEmail);
      onJoined?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join group.");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreview = () => {
    if (onPreviewViewOnly) {
      onPreviewViewOnly();
      return;
    }
    setActiveNav("group", groupId);
  };

  const subtitleParts: string[] = [];
  if (inviterName) subtitleParts.push(`Invited by ${inviterName}`);
  if (typeof memberCount === "number" && memberCount > 0) {
    subtitleParts.push(
      `${memberCount} ${memberCount === 1 ? "member" : "members"}`
    );
  }

  return (
    <div className="min-h-screen bg-alabaster bg-ledger-paper text-light-on-surface">
      <div className="min-h-screen w-full max-w-[480px] md:max-w-[1280px] mx-auto px-4 md:px-6 py-6 flex flex-col justify-between gap-5">
        {/* Top Brand Header */}
        <header className="flex items-center justify-between pt-2 md:pt-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} className="md:w-10 md:h-10" />
            <span className="text-title-md font-semibold text-light-on-surface tracking-tight">
              Splitr
            </span>
          </div>

          <Badge variant="emerald" size="md">
            <Icon name="link" size={14} />
            <span>Group invite</span>
          </Badge>
        </header>

        {/* Centered Invitation Hero + Join Card */}
        <main className="flex-1 flex flex-col items-center justify-center py-6">
          <div className="w-full max-w-[460px] flex flex-col gap-5">
            {/* Ledger Invitation Pass Card */}
            <Card variant="elevated" padding="none" className="overflow-hidden">
              <div className="px-5 py-4 border-b border-warm-stone bg-alabaster/70 flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-light-surface-card border border-warm-stone flex items-center justify-center shrink-0">
                  <Icon
                    name={getInviteCategoryIcon(groupCategory)}
                    size={24}
                    className="text-light-on-surface"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[0.6875rem] leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted block">
                    Ledger Invitation Pass
                  </span>
                  <h1 className="text-headline-md font-bold text-light-on-surface text-balance truncate">
                    {groupName}
                  </h1>
                  {subtitleParts.length > 0 && (
                    <p className="text-body-sm text-light-on-surface-muted truncate">
                      {subtitleParts.join(" • ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-4 sm:p-5 md:p-6 flex flex-col gap-4">
                <p className="text-body-sm text-light-on-surface-muted">
                  Enter your name and email to join this shared ledger and start splitting expenses.
                </p>

                <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="invite-name"
                      className="text-label-sm font-semibold text-light-on-surface"
                    >
                      Your name
                    </label>
                    <input
                      id="invite-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Kabir Mehta"
                      required
                      className="min-h-[48px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="invite-email"
                      className="text-label-sm font-semibold text-light-on-surface"
                    >
                      Email address
                    </label>
                    <input
                      id="invite-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="kabir@example.in"
                      required
                      className="min-h-[48px] w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
                    />
                  </div>

                  {error && (
                    <p role="alert" className="text-body-sm text-light-error">
                      {error}
                    </p>
                  )}

                  <div className="flex flex-col gap-2 pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      loading={submitting}
                      loadingText="Joining..."
                      disabled={submitting}
                      className="w-full"
                    >
                      Join Group
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      disabled={submitting}
                      onClick={handlePreview}
                      className="w-full"
                    >
                      Preview View-Only
                    </Button>
                  </div>
                </form>
              </div>
            </Card>

            <div className="text-center">
              {onUseRecoveryLink ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onUseRecoveryLink}
                  className="inline-flex items-center justify-center min-h-[48px] px-3 rounded-md text-body-sm text-light-on-surface-muted hover:text-light-on-surface underline decoration-warm-stone underline-offset-4 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                >
                  Already have Splitr on another device? Sign in or paste your
                  link
                </button>
              ) : (
                <p className="text-body-sm text-light-on-surface-muted">
                  Already have Splitr on another device? Sign in or paste your
                  link
                </p>
              )}
            </div>
          </div>
        </main>

        <footer className="hidden md:block text-center text-light-on-surface-muted">
          <span className="text-body-sm">
            Private &amp; password-free • Ready in seconds
          </span>
        </footer>
      </div>
    </div>
  );
}
