

export type ShareTab = "share" | "members" | "settings";

/** Segmented controls: three parts on phones, two on desktop. */
export function SectionSwitcher({
  activeTab,
  setActiveTab,
  showSettingsTab,
  memberCount,
}: {
  activeTab: ShareTab;
  setActiveTab: (tab: ShareTab) => void;
  showSettingsTab: boolean;
  memberCount: number;
}) {
  return (
    <>
      <div
        role="group"
        aria-label="Share, manage members, or group settings"
        className={`md:hidden grid ${
          showSettingsTab ? "grid-cols-3" : "grid-cols-2"
        } gap-1 p-1 rounded-full bg-light-surface-subtle`}
      >
        <button
          type="button"
          aria-pressed={activeTab === "share"}
          onClick={() => setActiveTab("share")}
          className={`min-h-tap-lg md:min-h-control rounded-full text-label-sm transition-colors duration-150 cursor-pointer ${
            activeTab === "share"
              ? "bg-obsidian text-on-obsidian"
              : "text-light-on-surface-muted hover:text-light-on-surface"
          }`}
        >
          Share link
        </button>
        <button
          type="button"
          aria-pressed={activeTab === "members"}
          onClick={() => setActiveTab("members")}
          className={`min-h-tap-lg md:min-h-control rounded-full text-label-sm transition-colors duration-150 cursor-pointer ${
            activeTab === "members"
              ? "bg-obsidian text-on-obsidian"
              : "text-light-on-surface-muted hover:text-light-on-surface"
          }`}
        >
          Members ({memberCount})
        </button>
        {showSettingsTab && (
          <button
            type="button"
            aria-pressed={activeTab === "settings"}
            onClick={() => setActiveTab("settings")}
            className={`min-h-tap-lg md:min-h-control rounded-full text-label-sm transition-colors duration-150 cursor-pointer ${
              activeTab === "settings"
                ? "bg-obsidian text-on-obsidian"
                : "text-light-on-surface-muted hover:text-light-on-surface"
            }`}
          >
            Settings
          </button>
        )}
      </div>
      {showSettingsTab && (
        <div
          role="group"
          aria-label="Group modal sections"
          className="hidden md:inline-grid grid-cols-2 gap-1 p-1 rounded-full bg-light-surface-subtle"
        >
          <button
            type="button"
            aria-pressed={activeTab !== "settings"}
            onClick={() => setActiveTab("share")}
            className={`min-h-tap md:min-h-control-sm px-4 rounded-full text-label-sm font-semibold transition-colors cursor-pointer ${
              activeTab !== "settings"
                ? "bg-obsidian text-on-obsidian"
                : "text-light-on-surface-muted hover:text-light-on-surface"
            }`}
          >
            Invite &amp; members
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "settings"}
            onClick={() => setActiveTab("settings")}
            className={`min-h-tap md:min-h-control-sm px-4 rounded-full text-label-sm font-semibold transition-colors cursor-pointer ${
              activeTab === "settings"
                ? "bg-obsidian text-on-obsidian"
                : "text-light-on-surface-muted hover:text-light-on-surface"
            }`}
          >
            Settings
          </button>
        </div>
      )}
    </>
  );
}
