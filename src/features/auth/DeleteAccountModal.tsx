import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { formatINR } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import { AccountChangeCode } from "@/features/auth/AccountChangeCode";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";

export interface DeleteAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface UnsettledGroupSummary {
  id: string;
  name: string;
  balance?: number;
}

function parseUnsettledGroups(data: Record<string, unknown>): UnsettledGroupSummary[] {
  const rawList = Array.isArray(data.unsettledGroups)
    ? data.unsettledGroups
    : Array.isArray(data.groups)
      ? data.groups
      : [];

  return rawList
    .map((item, idx): UnsettledGroupSummary | null => {
      if (typeof item === "string") {
        return { id: `ug-${idx}`, name: item };
      }
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const name =
          (typeof rec.groupName === "string" && rec.groupName) ||
          (typeof rec.name === "string" && rec.name) ||
          (typeof rec.groupId === "string" && rec.groupId) ||
          `Group ${idx + 1}`;
        const id =
          (typeof rec.groupId === "string" && rec.groupId) ||
          (typeof rec._id === "string" && rec._id) ||
          `ug-${idx}`;
        const rawBal =
          typeof rec.amount === "number"
            ? rec.amount
            : typeof rec.net === "number"
              ? rec.net
              : typeof rec.balance === "number"
                ? rec.balance
                : undefined;
        return { id, name, balance: rawBal };
      }
      return null;
    })
    .filter((g): g is UnsettledGroupSummary => Boolean(g));
}

export function DeleteAccountModal({
  isOpen,
  onClose,
}: DeleteAccountModalProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const deleteMyAccount = useAppStore((s) => s.deleteMyAccount);

  const [emailInput, setEmailInput] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [unsettledGroups, setUnsettledGroups] = useState<
    UnsettledGroupSummary[] | null
  >(null);
  const [confirmUnsettledChecked, setConfirmUnsettledChecked] = useState(false);
  /** The server asked for an emailed code: the deletion to repeat with it. */
  const [awaitingCode, setAwaitingCode] = useState<{
    confirmEmail: string;
    confirmUnsettled: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setEmailInput("");
      setDeleting(false);
      setError("");
      setUnsettledGroups(null);
      setConfirmUnsettledChecked(false);
      setAwaitingCode(null);
    }
  }, [isOpen]);

  const accountEmail = currentUser?.email?.trim() ?? "";
  const emailMatches =
    Boolean(accountEmail) &&
    emailInput.trim().toLowerCase() === accountEmail.toLowerCase();

  const runDelete = async (confirmUnsettled: boolean) => {
    if (!emailMatches || deleting) return;
    setError("");
    setDeleting(true);
    const request = { confirmEmail: emailInput.trim(), confirmUnsettled };
    try {
      await deleteMyAccount(request);
      onClose();
    } catch (err) {
      if (
        !confirmUnsettled &&
        err instanceof ApiError &&
        err.status === 409
      ) {
        const parsed = parseUnsettledGroups(err.data);
        setUnsettledGroups(
          parsed.length > 0
            ? parsed
            : [{ id: "unsettled", name: "Active groups with unsettled balances" }]
        );
        return;
      }
      if (err instanceof ApiError && err.data?.code === "ACCOUNT_CHANGE_NEEDS_CODE") {
        setAwaitingCode(request);
        return;
      }
      setError(
        err instanceof Error ? err.message : "Could not delete account."
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runDelete(false);
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        if (!deleting) onClose();
      }}
      title="Delete account"
      subtitle="This can't be undone"
      maxWidthClass="md:max-w-[480px]"
    >
      {awaitingCode ? (
        <div className="p-4 sm:p-5">
          <AccountChangeCode
            action="delete_account"
            consequence="Entering it deletes your account."
            finishingText="Deleting your account..."
            finish={(emailProofToken) => deleteMyAccount({ ...awaitingCode, emailProofToken })}
            onDone={onClose}
          />
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          <div className="rounded-xl bg-coral-tint/60 border border-coral/25 p-3.5 flex items-start gap-2.5 text-on-coral-tint">
            <Icon name="warning" size={18} className="shrink-0 mt-0.5" />
            <div className="space-y-1 text-body-sm">
              <p className="font-semibold">This action cannot be undone.</p>
              <p>
                Your profile, email, UPI ID, linked devices, passkeys, and push
                subscriptions will be permanently erased. Shared group expense
                math is preserved as &ldquo;Deleted user&rdquo; so your
                co-members&apos; balances remain accurate.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="delete-account-email"
              className="block text-label-sm text-light-on-surface-muted"
            >
              Type your account email{" "}
              {accountEmail && (
                <span className="font-mono text-light-on-surface">
                  ({accountEmail})
                </span>
              )}{" "}
              to confirm
            </label>
            <input
              id="delete-account-email"
              type="email"
              autoComplete="off"
              disabled={deleting}
              value={emailInput}
              onChange={(e) => {
                setEmailInput(e.target.value);
                setUnsettledGroups(null);
                setConfirmUnsettledChecked(false);
              }}
              placeholder={accountEmail || "you@example.com"}
              className="min-h-tap w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus-visible:border-obsidian focus-visible:ring-2 focus-visible:ring-obsidian/20 disabled:opacity-60"
            />
          </div>

          {unsettledGroups && (
            <div
              role="alert"
              className="rounded-xl bg-amber-tint border border-amber p-3.5 space-y-2.5 text-on-amber-tint"
            >
              <div className="flex items-start gap-2">
                <Icon name="warning" size={17} className="shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-body-sm font-semibold">
                    You still have unsettled balances
                  </p>
                  <p className="text-body-sm">
                    Deleting now will anonymize your name to &ldquo;Deleted
                    user&rdquo; while keeping these group balances intact:
                  </p>
                </div>
              </div>
              <ul className="space-y-1 pl-6 list-disc text-body-sm">
                {unsettledGroups.map((g) => (
                  <li key={g.id}>
                    <span className="font-semibold">{g.name}</span>
                    {typeof g.balance === "number" && (
                      <span className="ml-1.5">
                        ({formatINR(g.balance, true)})
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 pt-1 cursor-pointer text-body-sm font-medium">
                <input
                  type="checkbox"
                  checked={confirmUnsettledChecked}
                  disabled={deleting}
                  onChange={(e) => setConfirmUnsettledChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber accent-obsidian cursor-pointer"
                />
                <span>Yes, delete despite unsettled balances</span>
              </label>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              disabled={deleting}
              onClick={onClose}
            >
              Cancel
            </Button>
            {unsettledGroups ? (
              <Button
                type="button"
                variant="danger"
                disabled={!emailMatches || !confirmUnsettledChecked}
                loading={deleting}
                loadingText="Deleting..."
                onClick={() => void runDelete(true)}
              >
                Understand &amp; delete anyway
              </Button>
            ) : (
              <Button
                type="submit"
                variant="danger"
                disabled={!emailMatches}
                loading={deleting}
                loadingText="Deleting..."
              >
                Delete account
              </Button>
            )}
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
