import { Icon } from "@/components/Icon";

export const QUIET_LINK =
  "inline-flex items-center justify-center min-h-tap md:min-h-control-sm px-3 rounded-md text-body-sm font-semibold text-light-on-surface underline underline-offset-4 cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian";

/** Card heading with a small back arrow inline at the top-left. */
export function CardHeading({
  title,
  onBack,
  disabled,
}: {
  title: string;
  onBack: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-1 -ml-2">
      <button
        type="button"
        aria-label="Back"
        disabled={disabled}
        onClick={onBack}
        className="inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-full text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
      >
        <Icon name="arrow_back" size={20} />
      </button>
      <h2 className="text-headline-md font-semibold text-light-on-surface">
        {title}
      </h2>
    </div>
  );
}
