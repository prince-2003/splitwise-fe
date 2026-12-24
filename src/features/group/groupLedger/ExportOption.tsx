import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { KineticDots } from "@/components/Button";

export interface OptionProps {
  icon: IconName;
  title: string;
  description: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function ExportOption({ icon, title, description, busy = false, disabled = false, onClick }: OptionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy}
      className="w-full min-h-[56px] flex items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-light-surface-subtle transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
    >
      <span className="w-9 h-9 rounded-full bg-light-surface-subtle flex items-center justify-center shrink-0 text-light-on-surface">
        <Icon name={icon} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-md font-semibold text-light-on-surface">
          {title}
        </span>
        <span className="block text-body-sm text-light-on-surface-muted">
          {busy ? "Preparing..." : description}
        </span>
      </span>
      {busy && <KineticDots className="text-light-on-surface-muted" />}
    </button>
  );
}
