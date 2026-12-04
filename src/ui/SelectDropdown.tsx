import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/ui/Icon";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  hint?: string;
}

export interface SelectDropdownProps {
  id?: string;
  ariaLabel: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  variant?: "pill" | "field";
  disabled?: boolean;
  className?: string;
}

/**
 * Custom Stitch-styled listbox dropdown replacing raw OS `<select>` menus.
 */
export function SelectDropdown({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  variant = "pill",
  disabled = false,
  className = "",
}: SelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  const triggerClass =
    variant === "pill"
      ? "min-h-[48px] md:min-h-[40px] w-full px-4 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle"
      : "min-h-[48px] w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface hover:border-light-outline-strong";

  return (
    <div ref={rootRef} className={`relative ${className}`.trim()}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`${triggerClass} flex items-center justify-between gap-2 transition-colors focus:outline-none focus:border-obsidian disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer`}
      >
        <span className="truncate">{selected?.label ?? ""}</span>
        <Icon
          name="expand_more"
          size={16}
          className={`text-light-on-surface-muted transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 md:right-auto md:min-w-[210px] mt-1.5 z-50 bg-light-surface-card border border-warm-stone rounded-xl shadow-[0_12px_32px_rgba(18,19,22,0.12)] py-1.5 max-h-60 overflow-y-auto"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full min-h-[44px] md:min-h-[38px] px-3.5 py-1.5 text-left flex items-center justify-between gap-2 text-body-sm transition-colors ${
                    opt.disabled
                      ? "opacity-45 cursor-not-allowed text-light-on-surface-muted"
                      : isSelected
                      ? "bg-light-surface-subtle text-light-on-surface font-semibold cursor-pointer"
                      : "text-light-on-surface hover:bg-alabaster cursor-pointer"
                  }`}
                >
                  <span className="truncate">
                    {opt.label}
                    {opt.hint ? (
                      <span className="text-[11px] text-light-on-surface-muted ml-1">
                        {opt.hint}
                      </span>
                    ) : null}
                  </span>
                  {isSelected && (
                    <Icon
                      name="check"
                      size={15}
                      className="text-obsidian shrink-0"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
