import { useEffect, useState, type FormEvent } from "react";
import { useAppStore } from "@/core/store";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";

export interface AddFriendModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetGroupId?: string | null;
}

export function AddFriendModal({
  isOpen,
  onClose,
  targetGroupId = null,
}: AddFriendModalProps) {
  const { addFriend, addMemberToGroup } = useAppStore();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setEmail("");
    setSubmitting(false);
    setError("");
  }, [isOpen, targetGroupId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !email.trim()) {
      setError("Name and email are required.");
      return;
    }

    setSubmitting(true);
    try {
      if (targetGroupId) {
        await addMemberToGroup(targetGroupId, name.trim(), email.trim());
      } else {
        await addFriend(name.trim(), email.trim());
      }
      setName("");
      setEmail("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={targetGroupId ? "Add member to Group" : "Add friend"}
      subtitle={
        targetGroupId
          ? "They will be added to this group and receive a personal invite link."
          : "Start a 1-on-1 ledger to split expenses together."
      }
      maxWidthClass="md:max-w-[460px]"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-4 sm:p-5 space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="add-friend-name"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Name
            <span className="text-light-error ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="add-friend-name"
            type="text"
            required
            aria-required="true"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Kabir Mehta"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="add-friend-email"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Email
            <span className="text-light-error ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="add-friend-email"
            type="email"
            required
            aria-required="true"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="kabir@example.com"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="text-body-sm text-on-coral-tint bg-coral-tint border border-coral/25 px-3.5 py-2.5 rounded-xl"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-warm-stone">
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            loadingText="Adding..."
          >
            {targetGroupId ? "Add member" : "Add friend"}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
