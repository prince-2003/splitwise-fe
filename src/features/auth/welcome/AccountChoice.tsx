import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import type {
  WelcomeEntryViewProps,
  WelcomeMode,
} from "@/features/auth/WelcomeEntryView";
import type { RememberedAccount } from "@/store/types";

interface AccountChoiceProps {
  inviteContext: WelcomeEntryViewProps["inviteContext"];
  remembered: RememberedAccount[];
  switchingId: string | null;
  error: string;
  onSwitch: (personId: string) => void;
  onChoose: (mode: WelcomeMode) => void;
}

/** First step: a remembered account, a new one, or signing in. */
export function AccountChoice({
  inviteContext,
  remembered: rememberedList,
  switchingId,
  error,
  onSwitch: handleSwitchRemembered,
  onChoose: chooseMode,
}: AccountChoiceProps) {
  return (
    <div className="space-y-[clamp(0.625rem,1.6dvh,1rem)]">
      {inviteContext && (
        <div>
          <h2 className="text-headline-md font-semibold text-light-on-surface">
            {inviteContext.groupName
              ? `Sign in to join ${inviteContext.groupName}`
              : "Sign in to join"}
          </h2>
          <p className="text-body-sm text-light-on-surface-muted mt-1">
            You&apos;ll join automatically.
          </p>
        </div>
      )}

      {rememberedList.length > 0 && (
        <div className="space-y-1.5" data-testid="remembered-accounts">
          {rememberedList.map((acct) => (
            <button
              key={acct.id}
              type="button"
              disabled={!!switchingId}
              onClick={() => handleSwitchRemembered(acct.id)}
              className="w-full min-h-tap-lg px-4 rounded-xl bg-light-surface-card border border-warm-stone text-left flex items-center justify-between gap-2 hover:bg-light-surface-subtle cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <span className="min-w-0">
                <span className="block text-label-lg font-semibold text-light-on-surface truncate">
                  Continue as {acct.name}
                </span>
                <span className="block text-label-sm text-light-on-surface-muted truncate">
                  {acct.email}
                </span>
              </span>
              <Icon name="chevron_right" size={18} />
            </button>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="text-body-sm text-light-error">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="primary"
          onClick={() => chooseMode("new")}
          className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
        >
          Create account
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => chooseMode("existing")}
          className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
        >
          Sign in
        </Button>
        {inviteContext?.onPreviewViewOnly && (
          <button
            type="button"
            onClick={inviteContext.onPreviewViewOnly}
            className="inline-flex items-center justify-center min-h-tap md:min-h-control-sm px-3 rounded-md text-body-sm font-semibold cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian text-light-on-surface-muted underline underline-offset-4"
          >
            Preview group
          </button>
        )}
      </div>

      <p className="text-center text-label-sm leading-snug text-light-on-surface-muted">
        By continuing you agree to the{" "}
        <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm">
          Terms
        </a>{" "}
        and{" "}
        <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2 hover:text-light-on-surface focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian rounded-sm">
          Privacy Policy
        </a>
        .
      </p>
    </div>
  );
}
