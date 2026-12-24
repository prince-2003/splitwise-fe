import type { FormEvent } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { CardHeading, QUIET_LINK } from "@/features/auth/welcome/shared";
import { useState } from "react";

interface SignInFormProps {
  email: string;
  setEmail: (email: string) => void;
  error: string;
  submitting: boolean;
  passkeySupported: boolean;
  passkeyLoading: boolean;
  onSubmit: (e: FormEvent) => void;
  onPasskey: () => void;
  onBackupCode: () => void;
  onPasteLink: () => void;
  onBack: () => void;
}

export function SignInForm({
  email,
  setEmail,
  error,
  submitting,
  passkeySupported,
  passkeyLoading,
  onSubmit: handleExistingSubmit,
  onPasskey: handlePasskeySignIn,
  onBackupCode,
  onPasteLink: handlePairTrigger,
  onBack,
}: SignInFormProps) {
  const [showRecoverOptions, setShowRecoverOptions] = useState(false);

  return (
    <>
      <CardHeading
        title="Sign in"
        onBack={onBack}
        disabled={submitting || passkeyLoading}
      />

      <form
        onSubmit={handleExistingSubmit}
        className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]"
      >
        <div className="flex flex-col gap-1">
          <label
            htmlFor="entry-existing-email"
            className="text-label-sm font-semibold text-light-on-surface"
          >
            Email address
          </label>
          <input
            id="entry-existing-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ananya@example.in"
            required
            className="h-[clamp(2.5rem,5.2dvh,3rem)] min-h-control w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        {error && (
          <p role="alert" className="text-body-sm text-light-error">
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          loading={submitting}
          loadingText="Asking your devices..."
          disabled={submitting || passkeyLoading}
          className="mt-0.5 w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
        >
          Continue
        </Button>
      </form>

      <p className="text-center text-label-sm leading-snug text-light-on-surface-muted">
        We&apos;ll ask your signed-in devices to approve.
      </p>

      <div className="space-y-[clamp(0.375rem,1dvh,0.625rem)]">
        {passkeySupported && (
          <Button
            type="button"
            variant="secondary"
            loading={passkeyLoading}
            loadingText="Checking passkey..."
            disabled={submitting || passkeyLoading}
            onClick={handlePasskeySignIn}
            className="w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
          >
            <Icon name="key" size={16} />
            <span>Use a passkey</span>
          </Button>
        )}

        <div className="flex flex-col items-center gap-0.5 text-center">
          <button
            type="button"
            aria-expanded={showRecoverOptions}
            disabled={submitting || passkeyLoading}
            onClick={() => setShowRecoverOptions((prev) => !prev)}
            className={`${QUIET_LINK} gap-1.5 no-underline text-light-on-surface-muted hover:text-light-on-surface`}
          >
            <span>I don&apos;t have my devices</span>
            <Icon
              name={showRecoverOptions ? "expand_less" : "expand_more"}
              size={16}
            />
          </button>
          {showRecoverOptions && (
            <button
              type="button"
              disabled={submitting || passkeyLoading}
              onClick={onBackupCode}
              className={QUIET_LINK}
            >
              Use a backup code
            </button>
          )}
          <button
            type="button"
            disabled={submitting || passkeyLoading}
            onClick={handlePairTrigger}
            className={QUIET_LINK}
          >
            Paste a sign-in link
          </button>
        </div>
      </div>
    </>
  );
}
