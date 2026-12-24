import type { FormEvent } from "react";
import { Button } from "@/components/Button";
import { CardHeading } from "@/features/auth/welcome/shared";

interface CreateAccountFormProps {
  name: string;
  setName: (name: string) => void;
  email: string;
  setEmail: (email: string) => void;
  error: string;
  submitting: boolean;
  onSubmit: (e: FormEvent) => void;
  onBack: () => void;
}

export function CreateAccountForm({
  name,
  setName,
  email,
  setEmail,
  error,
  submitting,
  onSubmit: handleSubmit,
  onBack,
}: CreateAccountFormProps) {
  return (
    <>
      <CardHeading
        title="Create account"
        onBack={onBack}
        disabled={submitting}
      />

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-[clamp(0.5rem,1.3dvh,0.75rem)]"
      >
        <div className="flex flex-col gap-1">
          <label
            htmlFor="entry-name"
            className="text-label-sm font-semibold text-light-on-surface"
          >
            Your name
          </label>
          <input
            id="entry-name"
            name="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ananya Sharma"
            required
            className="h-[clamp(2.5rem,5.2dvh,3rem)] min-h-control w-full rounded-lg bg-alabaster border border-light-outline-input px-4 text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="entry-email"
            className="text-label-sm font-semibold text-light-on-surface"
          >
            Email address
          </label>
          <input
            id="entry-email"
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
          loadingText="Connecting..."
          disabled={submitting}
          className="mt-0.5 w-full min-h-[clamp(2.5rem,5.2dvh,3rem)]! h-[clamp(2.5rem,5.2dvh,3rem)]"
        >
          Continue
        </Button>
      </form>

      <p className="text-center text-label-sm leading-snug text-light-on-surface-muted">
        We&apos;ll email you a 6-digit code.
      </p>
    </>
  );
}
