import type { FormEvent } from "react";
import { Button } from "@/components/Button";
import { CardHeading } from "@/features/auth/welcome/shared";

interface SignInLinkFormProps {
  link: string;
  setLink: (link: string) => void;
  error: string;
  unlocking: boolean;
  onSubmit: (e: FormEvent) => void;
  onBack: () => void;
}

export function SignInLinkForm({
  link: recoveryLink,
  setLink: setRecoveryLink,
  error: recoveryError,
  unlocking,
  onSubmit: handleUnlockSubmit,
  onBack,
}: SignInLinkFormProps) {
  return (
    <div className="space-y-[clamp(0.625rem,1.6dvh,1rem)]">
      <CardHeading
        title="Paste a sign-in link"
        onBack={onBack}
        disabled={unlocking}
      />

      <form
        onSubmit={handleUnlockSubmit}
        className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]"
      >
        <div className="flex flex-col gap-1">
          <label
            htmlFor="welcome-recovery-link"
            className="text-label-sm font-semibold text-light-on-surface"
          >
            Sign-in link
          </label>
          <input
            id="welcome-recovery-link"
            type="text"
            value={recoveryLink}
            onChange={(e) => setRecoveryLink(e.target.value)}
            placeholder="Paste your Splitr link here"
            className="h-[clamp(2.5rem,5.2dvh,3rem)] min-h-control w-full rounded-lg bg-alabaster border border-light-outline-input px-4 font-mono text-base md:text-mono-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        {recoveryError && (
          <p role="alert" className="text-body-sm text-light-error">
            {recoveryError}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          loading={unlocking}
          loadingText="Signing in..."
          disabled={unlocking || !recoveryLink.trim()}
          className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
        >
          Continue
        </Button>
      </form>

    </div>
  );
}
