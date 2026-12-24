import { useAppStore } from "@/store";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyArt } from "@/components/EmptyArt";
import { Icon } from "@/components/Icon";
import { LedgerSkeletonRows, SkeletonLine } from "@/components/Skeleton";

interface NoGroupStateProps {
  isLoading: boolean;
  noGroups: boolean;
  onNewGroup: () => void;
}

/** Loading skeleton or "no groups / group not found" card when no group is active. */
export function NoGroupState({ isLoading, noGroups, onNewGroup }: NoGroupStateProps) {
  const { currentUser, setActiveNav } = useAppStore();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonLine className="h-12 w-56 rounded-xl" />
        <LedgerSkeletonRows count={4} />
      </div>
    );
  }

  return (
    <Card variant="elevated" padding="lg" className="text-center space-y-3 py-12">
      <EmptyArt kind={noGroups ? "no-groups" : "not-found"} />
      <div className="space-y-1">
        <h1 className="text-title-md font-semibold text-light-on-surface">
          {noGroups ? "No groups on your account yet" : "Group not found"}
        </h1>
        <p className="text-body-sm text-light-on-surface-muted max-w-xs mx-auto">
          {noGroups
            ? "Create your first trip or flat group to start splitting expenses."
            : "This group may have been removed or its invite link expired."}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        {currentUser && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveNav("dashboard", null)}
          >
            <Icon name="arrow_back" size={16} />
            <span>All groups</span>
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={onNewGroup}>
          <Icon name="add" size={16} />
          <span>Create group</span>
        </Button>
      </div>
    </Card>
  );
}
