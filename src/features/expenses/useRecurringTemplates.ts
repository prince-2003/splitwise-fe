import { useMemo, useState } from "react";
import { isRecurringTemplateDue } from "@/domain/ledger/recurring";
import { useAppStore } from "@/store";
import type { Group, RecurringTemplate } from "@/domain/types";

interface RecurringTemplatesInput {
  activeGroup: Group;
  templates: RecurringTemplate[];
  hasWriteAccess: boolean;
  isArchived: boolean;
  isDirectGroup: boolean;
}

/** Visible/due templates for a group plus post/skip/pause/delete handlers. */
export function useRecurringTemplates({
  activeGroup,
  templates,
  hasWriteAccess,
  isArchived,
  isDirectGroup,
}: RecurringTemplatesInput) {
  const {
    postRecurringTemplate,
    updateGroupTemplate,
    deleteGroupTemplate,
    pushToast,
  } = useAppStore();

  const [postingTemplateId, setPostingTemplateId] = useState<string | null>(null);
  const [skippingTemplateId, setSkippingTemplateId] = useState<string | null>(null);
  const [togglingTemplateId, setTogglingTemplateId] = useState<string | null>(null);
  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);

  const groupTemplates = useMemo(() => {
    if (!activeGroup || !hasWriteAccess || isArchived || isDirectGroup) {
      return [];
    }
    return templates.filter((t) => t.groupId === activeGroup.id);
  }, [activeGroup, hasWriteAccess, isArchived, isDirectGroup, templates]);

  const dueTemplates = useMemo(
    () => groupTemplates.filter((t) => isRecurringTemplateDue(t)),
    [groupTemplates]
  );

  const handlePostTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || postingTemplateId || skippingTemplateId) return;
    setPostingTemplateId(template.id);
    try {
      await postRecurringTemplate(activeGroup.id, template);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not post recurring expense",
        "error"
      );
    } finally {
      setPostingTemplateId(null);
    }
  };

  const handleSkipTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || postingTemplateId || skippingTemplateId) return;
    setSkippingTemplateId(template.id);
    try {
      await updateGroupTemplate(activeGroup.id, template.id, "advance");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not skip template",
        "error"
      );
    } finally {
      setSkippingTemplateId(null);
    }
  };

  const handleTogglePauseTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || togglingTemplateId || deletingTemplateId) return;
    setTogglingTemplateId(template.id);
    try {
      await updateGroupTemplate(
        activeGroup.id,
        template.id,
        template.paused ? "resume" : "pause"
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not update template",
        "error"
      );
    } finally {
      setTogglingTemplateId(null);
    }
  };

  const handleDeleteTemplate = async (template: RecurringTemplate) => {
    if (!activeGroup || togglingTemplateId || deletingTemplateId) return;
    setDeletingTemplateId(template.id);
    try {
      await deleteGroupTemplate(activeGroup.id, template.id);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not delete template",
        "error"
      );
    } finally {
      setDeletingTemplateId(null);
    }
  };

  return {
    groupTemplates,
    dueTemplates,
    postingTemplateId,
    skippingTemplateId,
    togglingTemplateId,
    deletingTemplateId,
    handlePostTemplate,
    handleSkipTemplate,
    handleTogglePauseTemplate,
    handleDeleteTemplate,
  };
}
