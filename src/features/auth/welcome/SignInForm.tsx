import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { PasskeySignInButton } from "@/features/auth/PasskeySignInButton";
import { CardHeading, QUIET_LINK } from "@/features/auth/welcome/shared";

interface SignInFormProps {
  email: string;
  setEmail: (email: string) => void;
  error: string;
  submitting: boolean;
  passkeySupported: boolean;
  onSubmit: (e: FormEvent) => void;
  onSuccess?: () => void;
  onPasteLink: () => void;
  onBack: () => void;
}

/** Passkey first; "Try another way" asks for the email, which starts the other steps. */
export function SignInForm({
  email,
  setEmail,
  error,
  submitting,
  passkeySupported,
  onSubmit,
  onSuccess,
  onPasteLink,
  onBack,
}: SignInFormProps) {
  const [anotherWay, setAnotherWay] = useState(false);

  if (passkeySupported && !anotherWay) {
    return (
      <>
        <CardHeading title="Sign in" onBack={onBack} />
        <PasskeySignInButton onSuccess={onSuccess} />
        <div className="text-center">
          <button type="button" onClick={() => setAnotherWay(true)} className={QUIET_LINK}>
            Try another way
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <CardHeading
        title="Sign in"
        onBack={passkeySupported ? () => setAnotherWay(false) : onBack}
        disabled={submitting}
      />

      <form onSubmit={onSubmit} className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]">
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
            autoFocus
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
          disabled={submitting}
          className="mt-0.5 w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
        >
          Continue
        </Button>
      </form>

      <p className="text-center text-label-sm leading-snug text-light-on-surface-muted">
        We&apos;ll ask your signed-in devices to approve. No devices? You can use your email next.
      </p>

      <div className="text-center">
        <button type="button" disabled={submitting} onClick={onPasteLink} className={QUIET_LINK}>
          Paste a sign-in link
        </button>
      </div>
    </>
  );
}
