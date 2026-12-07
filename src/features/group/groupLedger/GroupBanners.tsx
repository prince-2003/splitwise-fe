import type { Group } from "@/core/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";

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
            This group is archived — read-only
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
              ? "View-only on this device. Approve this sign-in on your other device, or scan a pairing QR from your other device to add expenses."
              : "View-only mode. Ask a group member for the invite link to join or add expenses."}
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
            to add expenses and track your balance.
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
