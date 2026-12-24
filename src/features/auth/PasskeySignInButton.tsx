import { useState } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { isPasskeyCancelledError, loginWithPasskey } from "@/lib/accountRecovery";

/** "Sign in with passkey", with what went wrong under it. */
export function PasskeySignInButton({
  email,
  disabled = false,
  onSuccess,
}: {
  email?: string;
  disabled?: boolean;
  onSuccess?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const signIn = async () => {
    if (loading) return;
    setError("");
    if (!navigator.onLine) {
      setError("You're offline. Reconnect to sign in with a passkey.");
      return;
    }
    setLoading(true);
    try {
      await loginWithPasskey(email);
      onSuccess?.();
    } catch (err) {
      // Browsers do not say whether the user cancelled or has no passkey here.
      setError(
        isPasskeyCancelledError(err)
          ? "No passkey was used. Try again, or try another way."
          : err instanceof Error
            ? err.message
            : "Could not sign in with a passkey."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="primary"
        loading={loading}
        loadingText="Checking passkey..."
        disabled={disabled || loading}
        onClick={() => void signIn()}
        className="w-full min-h-tap-lg"
      >
        <Icon name="key" size={16} />
        <span>Sign in with passkey</span>
      </Button>
      {error && (
        <p role="alert" className="text-body-sm text-light-error">
          {error}
        </p>
      )}
    </div>
  );
}
