import { computeKittyRemainingPaise } from "@/domain/ledger/kitty";
import { formatINR } from "@/domain/ledger/format";
import { useAppStore } from "@/store";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Expense, Group, Person } from "@/domain/types";

interface SettingsOptions {
  groupId: string | null;
  group: Group | undefined;
  ownerId: string;
  people: Person[];
  expenses: Expense[];
  onClose: () => void;
}

/** Name, category, kitty, archive and leave. Lives in the sheet so edits survive tab switches. */
export function useGroupSettingsForm({
  groupId,
  group,
  ownerId,
  people,
  expenses,
  onClose,
}: SettingsOptions) {
  const { updateGroup, archiveGroup, leaveGroup, pushToast } = useAppStore();
  const [groupNameInput, setGroupNameInput] = useState("");
  const [groupCategoryInput, setGroupCategoryInput] = useState("trip");
  const [kittyEnabledInput, setKittyEnabledInput] = useState(false);
  const [kittyHolderInput, setKittyHolderInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const isArchived = Boolean(group?.archivedAt);

  useEffect(() => {
    if (!group) return;
    setGroupNameInput(group.name);
    setGroupCategoryInput(group.category || "trip");
    setKittyEnabledInput(Boolean(group.kittyEnabled));
    setKittyHolderInput(
      group.kittyHolder || group.owner || group.memberIds[0] || ""
    );
  }, [group]);

  const kittyPoolPaise = useMemo(
    () =>
      group?.kittyEnabled
        ? computeKittyRemainingPaise(expenses.filter((e) => e.groupId === group.id))
        : 0,
    [group, expenses]
  );
  const oldHolderId = group?.kittyHolder || "";
  const nextHolderId = kittyHolderInput || ownerId;
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "the holder";
  const kittyNotice =
    kittyPoolPaise <= 0
      ? null
      : !kittyEnabledInput
        ? `${formatINR(kittyPoolPaise / 100)} left in the kitty will be paid back to contributors through Settle up.`
        : oldHolderId && nextHolderId !== oldHolderId
          ? `${formatINR(kittyPoolPaise / 100)} is currently with ${nameOf(oldHolderId)}. Settle up will ask them to pass it to ${nameOf(nextHolderId)}.`
          : null;

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!groupId || !groupNameInput.trim() || savingSettings) return;
    setSavingSettings(true);
    try {
      const prevKittyEnabled = Boolean(group?.kittyEnabled);
      const prevKittyHolder = group?.kittyHolder ?? "";
      const nextHolder = kittyHolderInput || ownerId;
      const kittyChanged =
        kittyEnabledInput !== prevKittyEnabled ||
        (kittyEnabledInput && nextHolder !== prevKittyHolder);
      await updateGroup(groupId, {
        name: groupNameInput.trim(),
        category: groupCategoryInput,
        ...(kittyChanged
          ? {
              kittyEnabled: kittyEnabledInput,
              kittyHolder: kittyEnabledInput ? nextHolder : null,
            }
          : {}),
      });
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update group",
        "error"
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!groupId || archiving) return;
    setArchiving(true);
    try {
      await archiveGroup(groupId, !isArchived);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update archive status",
        "error"
      );
    } finally {
      setArchiving(false);
    }
  };

  const handleLeaveGroup = async () => {
    if (!groupId || leaving) return;
    setLeaving(true);
    try {
      await leaveGroup(groupId);
      onClose();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not leave group",
        "error"
      );
    } finally {
      setLeaving(false);
    }
  };

  return {
    groupNameInput,
    setGroupNameInput,
    groupCategoryInput,
    setGroupCategoryInput,
    kittyEnabledInput,
    setKittyEnabledInput,
    kittyHolderInput,
    setKittyHolderInput,
    savingSettings,
    archiving,
    leaving,
    isArchived,
    kittyNotice,
    handleSaveSettings,
    handleToggleArchive,
    handleLeaveGroup,
  };
}

export type GroupSettingsForm = ReturnType<typeof useGroupSettingsForm>;
