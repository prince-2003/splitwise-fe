import { useEffect, useState, type FormEvent } from "react";
import { useAppStore } from "@/core/store";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { Icon, type IconName } from "@/ui/Icon";

export interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const GROUP_CATEGORIES: { id: string; label: string; icon: IconName }[] = [
  { id: "trip", label: "Trip", icon: "flight" },
  { id: "travel", label: "Travel", icon: "directions_car" },
  { id: "rent", label: "Rent", icon: "home" },
  { id: "food", label: "Food", icon: "restaurant" },
  { id: "default", label: "General", icon: "group" },
];

export function CreateGroupModal({ isOpen, onClose }: CreateGroupModalProps) {
  const { currentUser, createGroup } = useAppStore();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("trip");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setCategory("trip");
    setSubmitting(false);
    setError("");
  }, [isOpen]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!currentUser) {
      setError("Please sign in with your name and email first.");
      return;
    }
    if (!name.trim()) {
      setError("Group name is required.");
      return;
    }

    setSubmitting(true);
    try {
      await createGroup({
        name: name.trim(),
        category,
        members: [{ name: currentUser.name, email: currentUser.email }],
      });
      setName("");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create group."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Create Group"
      maxWidthClass="md:max-w-[460px]"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-4 sm:p-5 space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="create-group-name"
            className="block text-label-sm text-light-on-surface-muted"
          >
            Group Name
            <span className="text-coral ml-0.5" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="create-group-name"
            type="text"
            required
            aria-required="true"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Goa Trip"
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
          />
        </div>

        <div className="space-y-2">
          <span className="block text-label-sm text-light-on-surface-muted">
            Category
          </span>
          <div className="flex flex-wrap gap-2">
            {GROUP_CATEGORIES.map((cat) => {
              const selected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  aria-pressed={selected}
                  className={`min-h-[48px] md:min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-label-sm transition-colors cursor-pointer ${
                    selected
                      ? "bg-obsidian text-on-obsidian"
                      : "bg-alabaster border border-warm-stone text-light-on-surface hover:bg-light-surface-subtle"
                  }`}
                >
                  <Icon name={cat.icon} size={15} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-body-sm text-light-on-surface-muted bg-alabaster border border-warm-stone rounded-xl px-3.5 py-2.5">
          You&apos;ll be added as the group creator. Share the invite link
          afterward so friends can join.
        </p>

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
            loadingText="Creating..."
          >
            Create Group
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
