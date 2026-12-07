import { useState } from "react";
import { useAppStore } from "@/core/store";

/** Inline display-name editing state shared by the sidebar and mobile account sheet. */
export function useDisplayNameEditor() {
  const { renameCurrentUser, pushToast } = useAppStore();

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() || savingName) return;
    setSavingName(true);
    try {
      await renameCurrentUser(nameInput);
      setEditingName(false);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update name",
        "error"
      );
    } finally {
      setSavingName(false);
    }
  };

  return {
    editingName,
    setEditingName,
    nameInput,
    setNameInput,
    savingName,
    handleRenameSubmit,
  };
}
