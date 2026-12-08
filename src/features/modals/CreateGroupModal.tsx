import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  clearDraft,
  readDraft,
  STORAGE_KEYS,
  writeDraft,
} from "@/core/storageConstants";
import { useAppStore } from "@/core/store";
import { SW_APPLYING_EVENT } from "@/core/swUpdate";
import { BottomSheet } from "@/ui/BottomSheet";
import { Button } from "@/ui/Button";
import { haptic } from "@/ui/haptics";
import { Icon, type IconName } from "@/ui/Icon";

export interface GroupDraft {
  userId: string;
  name: string;
  category: string;
  members: { name: string; email: string }[];
  updatedAt: number;
}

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
  const [hydrated, setHydrated] = useState(false);
  const closingOrSavedRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef<GroupDraft | null>(null);

  const currentUserId = currentUser?.id ?? "";

  useEffect(() => {
    if (!isOpen) {
      latestDraftRef.current = null;
      setHydrated(false);
      return;
    }
    closingOrSavedRef.current = false;
    const draft = currentUserId
      ? readDraft<GroupDraft>(STORAGE_KEYS.DRAFT_GROUP, currentUserId)
      : null;

    setName(draft?.name ?? "");
    setCategory(draft?.category || "trip");
    setSubmitting(false);
    setError("");
    setHydrated(true);
  }, [isOpen, currentUserId]);

  latestDraftRef.current =
    isOpen && hydrated && currentUser && !closingOrSavedRef.current
      ? {
          userId: currentUser.id,
          name,
          category,
          members: [{ name: currentUser.name, email: currentUser.email }],
          updatedAt: Date.now(),
        }
      : null;

  useEffect(() => {
    if (!isOpen || !hydrated || closingOrSavedRef.current || !latestDraftRef.current) {
      return;
    }
    const snapshot: GroupDraft = {
      ...latestDraftRef.current,
      updatedAt: Date.now(),
    };
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      if (!closingOrSavedRef.current) {
        writeDraft(STORAGE_KEYS.DRAFT_GROUP, snapshot);
      }
    }, 150);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [isOpen, hydrated, currentUser, name, category]);

  useEffect(() => {
    if (!isOpen) return;
    const flushDraft = () => {
      if (closingOrSavedRef.current || !latestDraftRef.current) return;
      writeDraft(STORAGE_KEYS.DRAFT_GROUP, {
        ...latestDraftRef.current,
        updatedAt: Date.now(),
      });
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener(SW_APPLYING_EVENT, flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener(SW_APPLYING_EVENT, flushDraft);
    };
  }, [isOpen]);

  const cancelAndClearDraft = useCallback(() => {
    closingOrSavedRef.current = true;
    latestDraftRef.current = null;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    clearDraft(STORAGE_KEYS.DRAFT_GROUP);
  }, []);

  const handleClose = useCallback(() => {
    cancelAndClearDraft();
    onClose();
  }, [cancelAndClearDraft, onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!currentUser) {
      setError("Please sign in with your name and email first.");
      haptic("error");
      return;
    }
    if (!name.trim()) {
      setError("Group name is required.");
      haptic("error");
      return;
    }

    setSubmitting(true);
    try {
      await createGroup({
        name: name.trim(),
        category,
        members: [{ name: currentUser.name, email: currentUser.email }],
      });
      cancelAndClearDraft();
      setName("");
      haptic("success");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create group."
      );
      haptic("error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={handleClose}
      title="Create group"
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
            <span className="text-light-error ml-0.5" aria-hidden="true">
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
            className="min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-light-outline-input text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:outline-none focus:border-obsidian focus:ring-1 focus:ring-obsidian"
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
          <Button variant="secondary" disabled={submitting} onClick={handleClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            loadingText="Creating..."
          >
            Create group
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
