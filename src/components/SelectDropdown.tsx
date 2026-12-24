import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { motion } from "motion/react";
import { Icon } from "@/components/Icon";
import { STATUS_SWAP_TRANSITION } from "@/components/motion";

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
 * Custom Stitch-styled listbox dropdown replacing raw OS `<select>` menus
 * with full WAI-ARIA keyboard navigation and active-descendant tracking.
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
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value) ?? options[0];

  const findEnabledIndex = useCallback(
    (startIndex: number, step: 1 | -1): number => {
      if (options.length === 0) return -1;
      let idx = startIndex;
      for (let count = 0; count < options.length; count++) {
        idx = (idx + step + options.length) % options.length;
        if (!options[idx]?.disabled) return idx;
      }
      return -1;
    },
    [options]
  );

  const findFirstEnabled = useCallback(
    () => options.findIndex((o) => !o.disabled),
    [options]
  );

  const findLastEnabled = useCallback(() => {
    for (let i = options.length - 1; i >= 0; i--) {
      if (!options[i]?.disabled) return i;
    }
    return -1;
  }, [options]);

  const openWithIndex = useCallback(
    (preferredIdx?: number) => {
      if (disabled) return;
      const selIdx = options.findIndex((o) => o.value === value && !o.disabled);
      const nextIdx =
        preferredIdx !== undefined && preferredIdx >= 0
          ? preferredIdx
          : selIdx >= 0
            ? selIdx
            : findFirstEnabled();
      setActiveIndex(nextIdx);
      setOpen(true);
    },
    [disabled, options, value, findFirstEnabled]
  );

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
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        openWithIndex();
      } else {
        setActiveIndex((cur) =>
          findEnabledIndex(cur >= 0 ? cur : -1, 1)
        );
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openWithIndex(findLastEnabled());
      } else {
        setActiveIndex((cur) =>
          findEnabledIndex(cur >= 0 ? cur : 0, -1)
        );
      }
    } else if (e.key === "Home") {
      if (!open) return;
      e.preventDefault();
      setActiveIndex(findFirstEnabled());
    } else if (e.key === "End") {
      if (!open) return;
      e.preventDefault();
      setActiveIndex(findLastEnabled());
    } else if (e.key === "Enter" || e.key === " ") {
      if (!open) {
        e.preventDefault();
        openWithIndex();
        return;
      }
      if (activeIndex >= 0 && options[activeIndex] && !options[activeIndex].disabled) {
        e.preventDefault();
        onChange(options[activeIndex].value);
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  const activeOptionId =
    open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  const triggerClass =
    variant === "pill"
      ? "min-h-tap-lg md:min-h-control w-full px-4 rounded-full bg-light-surface-card border border-warm-stone text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-subtle"
      : "min-h-tap-lg w-full px-3.5 rounded-lg bg-alabaster border border-warm-stone text-body-md text-light-on-surface hover:border-light-outline-strong";

  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      className={`relative ${className}`.trim()}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        // A label replaces the button's text, so it has to carry the value too.
        aria-label={selected ? `${ariaLabel}: ${selected.label}` : ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        onClick={() => {
          if (disabled) return;
          if (open) setOpen(false);
          else openWithIndex();
        }}
        className={`${triggerClass} inline-flex items-center justify-between whitespace-nowrap gap-2 transition-colors focus-visible:border-obsidian disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer`}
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
        <motion.ul
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={STATUS_SWAP_TRANSITION}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          aria-activedescendant={activeOptionId}
          className="absolute origin-top md:origin-top-left left-0 right-0 md:right-auto md:min-w-[210px] mt-1.5 z-50 bg-light-surface-card border border-warm-stone rounded-xl shadow-(--shadow-overlay) py-1.5 max-h-60 overflow-y-auto"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <li key={opt.value} role="none">
                <button
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => {
                    if (!opt.disabled) setActiveIndex(idx);
                  }}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`w-full min-h-tap md:min-h-[38px] px-3.5 py-1.5 text-left flex items-center justify-between gap-2 text-body-sm transition-colors ${
                    opt.disabled
                      ? "opacity-45 cursor-not-allowed text-light-on-surface-muted"
                      : isSelected || isActive
                      ? "bg-light-surface-subtle text-light-on-surface font-semibold cursor-pointer"
                      : "text-light-on-surface hover:bg-alabaster cursor-pointer"
                  }`}
                >
                  <span className="truncate">
                    {opt.label}
                    {opt.hint ? (
                      <span className="text-caption text-light-on-surface-muted ml-1">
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
        </motion.ul>
      )}
    </div>
  );
}
