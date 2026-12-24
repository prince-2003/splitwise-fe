import { useRef } from "react";
import type { KeyboardEvent } from "react";
import {
  setThemePreference,
  useThemePreference,
  type ThemePreference,
} from "@/lib/theme";
import { Icon, type IconName } from "@/components/Icon";

const OPTIONS: { value: ThemePreference; label: string; icon: IconName }[] = [
  { value: "system", label: "System", icon: "monitor" },
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
];

export interface ThemeSwitchProps {
  /** "sheet" = roomy mobile layout, "compact" = desktop popover. */
  variant?: "compact" | "sheet";
}

/** Three-way System / Light / Dark segmented control (radiogroup). */
export function ThemeSwitch({ variant = "compact" }: ThemeSwitchProps) {
  const preference = useThemePreference();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const isSheet = variant === "sheet";

  const select = (index: number) => {
    const next = (index + OPTIONS.length) % OPTIONS.length;
    setThemePreference(OPTIONS[next].value);
    refs.current[next]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      select(index + 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      select(index - 1);
    }
  };

  return (
    <div className={isSheet ? "space-y-2" : "space-y-1.5"}>
      <span
        id={`theme-switch-label-${variant}`}
        className={`flex items-center justify-between font-semibold text-light-on-surface-muted ${
          isSheet ? "text-label-lg" : "text-label-sm px-1.5"
        }`}
      >
        <span>Theme</span>
        {/* The narrow desktop popover shows icons only, so name the current choice here. */}
        {!isSheet && (
          <span className="font-medium text-light-on-surface">
            {OPTIONS.find((o) => o.value === preference)?.label}
          </span>
        )}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`theme-switch-label-${variant}`}
        className={`grid grid-cols-3 gap-1 rounded-full bg-alabaster border border-warm-stone ${
          isSheet ? "p-1" : "p-0.5"
        }`}
      >
        {OPTIONS.map((opt, i) => {
          const active = preference === opt.value;
          return (
            <button
              key={opt.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={opt.label}
              title={opt.label}
              tabIndex={active ? 0 : -1}
              onClick={() => setThemePreference(opt.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`min-w-0 ${isSheet ? "min-h-tap px-2" : "min-h-[30px] px-1"} rounded-full inline-flex items-center justify-center gap-1.5 text-label-sm font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian ${
                active
                  ? "bg-obsidian text-on-obsidian"
                  : "text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle"
              }`}
            >
              <Icon name={opt.icon} size={isSheet ? 14 : 15} />
              {isSheet && <span>{opt.label}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
