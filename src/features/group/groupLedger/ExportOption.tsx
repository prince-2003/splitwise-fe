import type { ReactNode } from "react";
import { Icon, type IconName } from "@/ui/Icon";
import { KineticDots } from "@/ui/Button";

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
      className="w-full min-h-[64px] flex items-center gap-3.5 rounded-xl border border-warm-stone bg-light-surface-card px-4 py-3 text-left hover:bg-light-surface-subtle transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
    >
      <span className="w-10 h-10 rounded-lg bg-light-surface-subtle border border-warm-stone flex items-center justify-center shrink-0 text-light-on-surface">
        <Icon name={icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-md font-semibold text-light-on-surface">
          {title}
        </span>
        <span className="block text-body-sm text-light-on-surface-muted mt-0.5">
          {busy ? "Preparing..." : description}
        </span>
      </span>
      {busy && <KineticDots className="text-light-on-surface-muted" />}
    </button>
  );
}
