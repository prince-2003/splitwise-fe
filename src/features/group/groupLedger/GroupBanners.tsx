import type { Group } from "@/domain/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";

interface GroupBannersProps {
  activeGroup: Group;
  currentUserId: string;
  hasWriteAccess: boolean;
  hasGroupSecret: boolean;
  isArchived: boolean;
  groupError?: string;
  onJoinGroup: (groupId: string) => void;
}

export function GroupBanners({
  activeGroup,
  currentUserId,
  hasWriteAccess,
  hasGroupSecret,
  isArchived,
  groupError,
  onJoinGroup,
}: GroupBannersProps) {
  return (
    <>
      {/* Archived Read-Only Banner */}
      {isArchived && (
        <Card variant="subtle" padding="sm" className="flex items-center gap-2.5">
          <Icon
            name="archive"
            size={16}
            className="text-light-on-surface-muted shrink-0"
          />
          <p className="text-body-sm font-medium text-light-on-surface-muted">
            Archived · read-only
          </p>
        </Card>
      )}

      {/* Group Access / Invite / Error Banners */}
      {!hasWriteAccess && !hasGroupSecret && (
        <Card variant="subtle" padding="sm" className="flex items-start gap-2.5">
          <Icon
            name="lock"
            size={16}
            className="text-light-on-surface-muted shrink-0 mt-0.5"
          />
          <p className="text-body-sm text-light-on-surface-muted">
            {currentUserId && activeGroup.memberIds.includes(currentUserId)
              ? "View-only on this device. Approve it from your other device to add expenses."
              : "View-only. Ask a member for the invite link to join."}
          </p>
        </Card>
      )}

      {hasGroupSecret && !hasWriteAccess && (
        <Card
          variant="elevated"
          padding="md"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-body-sm text-light-on-surface">
            Join <strong className="font-semibold">{activeGroup.name}</strong>{" "}
            to add expenses.
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => onJoinGroup(activeGroup.id)}
          >
            Join Group
          </Button>
        </Card>
      )}

      {groupError && (
        <Card
          variant="coral"
          padding="sm"
          role="alert"
          className="flex items-start gap-2.5"
        >
          <Icon name="warning" size={16} className="shrink-0 mt-0.5" />
          <p className="text-body-sm font-medium">
            {groupError}
          </p>
        </Card>
      )}
    </>
  );
}
