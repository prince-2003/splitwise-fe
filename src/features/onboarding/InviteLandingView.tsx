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
  /**
   * Joining needs an account: the user picks sign up or sign in, and the app
   * joins this group (signed) once they are in.
   */
  onChooseSignIn?: (mode: "new" | "existing") => void;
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
  onChooseSignIn,
}: InviteLandingViewProps) {
  const setActiveNav = useAppStore((s) => s.setActiveNav);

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
                  <span className="text-caption leading-4 font-semibold uppercase tracking-wider text-light-on-surface-muted block">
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
                  Sign up or sign in to join this shared ledger. You&apos;ll
                  join automatically right after.
                </p>

                <div className="flex flex-col gap-2 pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => onChooseSignIn?.("new")}
                    className="w-full"
                  >
                    I&apos;m new to Splitr
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onChooseSignIn?.("existing")}
                    className="w-full"
                  >
                    I already use Splitr
                  </Button>
                  <button
                    type="button"
                    onClick={handlePreview}
                    className="inline-flex items-center justify-center min-h-[44px] px-3 rounded-md text-body-sm font-semibold text-light-on-surface-muted underline underline-offset-4 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
                  >
                    Preview View-Only
                  </button>
                </div>
              </div>
            </Card>

            <div className="text-center">
              {onUseRecoveryLink ? (
                <button
                  type="button"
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
