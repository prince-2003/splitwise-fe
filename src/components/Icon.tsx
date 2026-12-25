import type { ReactNode, SVGProps } from "react";
import { CATEGORY_META } from "@/domain/categories";
import type { ExpenseCategory } from "@/domain/types";

export type IconName =
  | "grid_view"
  | "receipt_long"
  | "group"
  | "devices"
  | "add"
  | "close"
  | "arrow_back"
  | "arrow_forward"
  | "arrow_downward"
  | "home"
  | "flight"
  | "restaurant"
  | "shopping_cart"
  | "bolt"
  | "directions_car"
  | "bed"
  | "movie"
  | "verified_user"
  | "lock"
  | "lock_open"
  | "link"
  | "qr_code_2"
  | "content_copy"
  | "check"
  | "check_circle"
  | "edit"
  | "delete"
  | "refresh"
  | "search"
  | "warning"
  | "error"
  | "info"
  | "person_add"
  | "more_horiz"
  | "expand_more"
  | "expand_less"
  | "swap_horiz"
  | "logout"
  | "key"
  | "shield"
  | "payments"
  | "tune"
  | "menu"
  | "panel_left"
  | "chevron_right"
  | "settings"
  | "flag"
  | "archive"
  | "download"
  | "print"
  | "description"
  | "table_chart"
  | "calendar"
  | "notifications"
  | "repeat"
  | "account_balance_wallet"
  | "sun"
  | "moon"
  | "monitor";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  size?: number;
  className?: string;
  filled?: boolean;
}

function renderGlyph(name: IconName, filled: boolean): ReactNode {
  const fillMode = filled ? "currentColor" : "none";

  switch (name) {
    case "grid_view":
      return (
        <>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" fill={fillMode} />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" fill={fillMode} />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" fill={fillMode} />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" fill={fillMode} />
        </>
      );
    case "receipt_long":
      return (
        <>
          <path
            d="M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5v-17Z"
            fill={fillMode}
          />
          <path
            d="M9.5 8.5h5M9.5 12h5M9.5 15.5h3"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
        </>
      );
    case "group":
      return (
        <>
          <circle cx="9.5" cy="8.5" r="3" fill={fillMode} />
          <path d="M4 19c0-2.8 2.5-4.5 5.5-4.5S15 16.2 15 19" fill={fillMode} />
          <circle cx="16.5" cy="9.5" r="2.2" fill={fillMode} />
          <path d="M16.5 14.5c2 0 3.5 1.3 3.5 3.5" />
        </>
      );
    case "devices":
      return (
        <>
          <path d="M4 16V6.5A1.5 1.5 0 0 1 5.5 5H19" />
          <path d="M2.5 18h10" />
          <rect x="14" y="9" width="7.5" height="11" rx="1.5" fill={fillMode} />
          <circle
            cx="17.75"
            cy="17.5"
            r="0.6"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "add":
      return <path d="M12 5v14M5 12h14" />;
    case "close":
      return <path d="M6 6l12 12M18 6L6 18" />;
    case "arrow_back":
      return <path d="M19 12H5M11 6l-6 6 6 6" />;
    case "arrow_forward":
      return <path d="M5 12h14M13 6l6 6-6 6" />;
    case "arrow_downward":
      return <path d="M12 5v14M6 13l6 6 6-6" />;
    case "home":
      return (
        <path
          d="M4 10.5L12 4l8 6.5V19.5a1 1 0 0 1-1 1h-4.5v-5.5h-5v5.5H5a1 1 0 0 1-1-1v-9Z"
          fill={fillMode}
        />
      );
    case "flight":
      return (
        <path
          d="M20.5 14.5v-2l-7-4.5V4.5a1.5 1.5 0 0 0-3 0V8l-7 4.5v2l7-2v4.5l-2 1.5V20l3.5-1 3.5 1v-1.5l-2-1.5v-4.5l7 2Z"
          fill={fillMode}
        />
      );
    case "restaurant":
      return (
        <>
          <path d="M6.5 4v6a2.5 2.5 0 0 0 5 0V4M9 4v16" />
          <path d="M16.5 4c1.7 0 2.5 1.8 2.5 4.5 0 2-1 3.5-2.5 3.5V20" />
        </>
      );
    case "shopping_cart":
      return (
        <>
          <path d="M3.5 5h2.2l2.3 9.5h9.5l2-6.5H6.5" fill={fillMode} />
          <circle cx="9.5" cy="19" r="1.3" fill="currentColor" stroke="none" />
          <circle cx="16.5" cy="19" r="1.3" fill="currentColor" stroke="none" />
        </>
      );
    case "bolt":
      return (
        <path
          d="M13.5 3L5.5 13.5H12L10.5 21L18.5 10.5H12L13.5 3Z"
          fill={fillMode}
        />
      );
    case "directions_car":
      return (
        <>
          <path
            d="M5 11l1.8-4.5A1.5 1.5 0 0 1 8.2 5.5h7.6a1.5 1.5 0 0 1 1.4 1l1.8 4.5v6.5a1 1 0 0 1-1 1h-1v1.5h-2v-1.5H9v1.5H7v-1.5H6a1 1 0 0 1-1-1V11Z"
            fill={fillMode}
          />
          <circle
            cx="8"
            cy="14.5"
            r="1"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
          <circle
            cx="16"
            cy="14.5"
            r="1"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "bed":
      return (
        <>
          <path d="M3.5 19V7M20.5 19v-6.5a2 2 0 0 0-2-2H10v5.5H3.5" />
          <circle cx="7" cy="11.5" r="1.8" fill={fillMode} />
          <path d="M3.5 16h17" />
        </>
      );
    case "movie":
      return (
        <>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2" fill={fillMode} />
          <path
            d="M4 9.5h16M8 5.5l2 4M14 5.5l2 4"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
        </>
      );
    case "verified_user":
      return (
        <>
          <path
            d="M12 3L5 6v5.5c0 4.8 3 8.8 7 9.5 4-.7 7-4.7 7-9.5V6l-7-3Z"
            fill={fillMode}
          />
          <path
            d="M9 12.2l2 2 4-4"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
        </>
      );
    case "lock":
      return (
        <>
          <rect x="5" y="10.5" width="14" height="9.5" rx="2" fill={fillMode} />
          <path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />
          <circle
            cx="12"
            cy="15.2"
            r="1.1"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "lock_open":
      return (
        <>
          <rect x="5" y="10.5" width="14" height="9.5" rx="2" fill={fillMode} />
          <path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 6.7-1.4" />
          <circle
            cx="12"
            cy="15.2"
            r="1.1"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "link":
      return (
        <>
          <path d="M10 14a4 4 0 0 1 0-5.7l2.5-2.5a4 4 0 0 1 5.7 5.7l-1.3 1.3" />
          <path d="M14 10a4 4 0 0 1 0 5.7l-2.5 2.5a4 4 0 0 1-5.7-5.7l1.3-1.3" />
        </>
      );
    case "qr_code_2":
      return (
        <>
          <rect x="4" y="4" width="6" height="6" rx="1" />
          <rect x="14" y="4" width="6" height="6" rx="1" />
          <rect x="4" y="14" width="6" height="6" rx="1" />
          <path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM17.5 14H20M14 17.5v2.5" />
        </>
      );
    case "content_copy":
      return (
        <>
          <rect x="8.5" y="7.5" width="10.5" height="12.5" rx="1.5" fill={fillMode} />
          <path d="M15.5 7.5V5.5A1.5 1.5 0 0 0 14 4H6.5A1.5 1.5 0 0 0 5 5.5V16a1.5 1.5 0 0 0 1.5 1.5h2" />
        </>
      );
    case "check":
      return <path d="M5 12.5l4.5 4.5L19 7.5" />;
    case "check_circle":
      return (
        <>
          <circle cx="12" cy="12" r="9" fill={fillMode} />
          <path
            d="M8.5 12.3l2.3 2.3 4.7-4.8"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
        </>
      );
    case "edit":
      return (
        <>
          <path d="M4 20h4l10.5-10.5a1.5 1.5 0 0 0 0-2.1L16.6 5.5a1.5 1.5 0 0 0-2.1 0L4 16v4Z" fill={fillMode} />
          <path d="M13 7l4 4" />
        </>
      );
    case "delete":
      return (
        <>
          <path d="M4.5 7h15M9.5 4.5h5M7 7l1 13h8l1-13" />
          <path d="M10.5 11v5M13.5 11v5" />
        </>
      );
    case "refresh":
      return (
        <>
          <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
          <path d="M19.5 4.5v4h-4" />
        </>
      );
    case "search":
      return (
        <>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4 4" />
        </>
      );
    case "warning":
      return (
        <>
          <path
            d="M12 3.8L3.5 19.2h17L12 3.8Z"
            fill={fillMode}
          />
          <path
            d="M12 9.5v4.5"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
          <circle
            cx="12"
            cy="16.7"
            r="0.8"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "error":
      return (
        <>
          <circle cx="12" cy="12" r="9" fill={fillMode} />
          <path
            d="M12 8v5"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
          <circle
            cx="12"
            cy="16"
            r="0.8"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "info":
      return (
        <>
          <circle cx="12" cy="12" r="9" fill={fillMode} />
          <path
            d="M12 11.5v5"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
          <circle
            cx="12"
            cy="8.3"
            r="0.8"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "person_add":
      return (
        <>
          <circle cx="9.5" cy="8.5" r="3" fill={fillMode} />
          <path d="M4 19c0-2.8 2.5-4.5 5.5-4.5S15 16.2 15 19" />
          <path d="M18.5 9.5v5M16 12h5" />
        </>
      );
    case "more_horiz":
      return (
        <>
          <circle cx="6.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="17.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </>
      );
    case "expand_more":
      return <path d="M6.5 9.5L12 15l5.5-5.5" />;
    case "expand_less":
      return <path d="M6.5 14.5L12 9l5.5 5.5" />;
    case "swap_horiz":
      return (
        <>
          <path d="M4.5 9h14M15 5.5L19 9l-4 3.5" />
          <path d="M19.5 15h-14M9 11.5L5 15l4 3.5" />
        </>
      );
    case "logout":
      return (
        <>
          <path d="M10 4.5H5.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5H10" />
          <path d="M9.5 12h10M16 8.5L19.5 12 16 15.5" />
        </>
      );
    case "key":
      return (
        <>
          <circle cx="8" cy="12" r="3.5" fill={fillMode} />
          <path d="M11.5 12H20M17 12v3M19.5 12v2" />
        </>
      );
    case "shield":
      return (
        <path
          d="M12 3L5 6v5.5c0 4.8 3 8.8 7 9.5 4-.7 7-4.7 7-9.5V6l-7-3Z"
          fill={fillMode}
        />
      );
    case "payments":
      return (
        <>
          <rect x="3.5" y="6.5" width="17" height="11" rx="2" fill={fillMode} />
          <circle
            cx="12"
            cy="12"
            r="2.2"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
          <path
            d="M6.5 9.5h.01M17.5 14.5h.01"
            stroke={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
          />
        </>
      );
    case "tune":
      return (
        <>
          <path d="M4 7h16M4 12h16M4 17h16" />
          <circle cx="9" cy="7" r="1.8" fill="currentColor" />
          <circle cx="15" cy="12" r="1.8" fill="currentColor" />
          <circle cx="10" cy="17" r="1.8" fill="currentColor" />
        </>
      );
    case "menu":
      return <path d="M4 7h16M4 12h16M4 17h16" />;
    case "panel_left":
      return (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <path d="M9 4v16" />
        </>
      );
    case "chevron_right":
      return <path d="M9 6l6 6-6 6" />;
    case "settings":
      return (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </>
      );
    case "flag":
      return (
        <>
          <path d="M5 21V4" />
          <path
            d="M5 4h11l-1.5 4L16 12H5"
            fill={fillMode}
          />
        </>
      );
    case "archive":
      return (
        <>
          <rect x="3.5" y="4.5" width="17" height="4" rx="1" fill={fillMode} />
          <path d="M5 8.5v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-10" />
          <path d="M10 13h4" />
        </>
      );
    case "download":
      return (
        <>
          <path d="M12 4v11M7.5 11.5 12 16l4.5-4.5" />
          <path d="M5 19.5h14" />
        </>
      );
    case "print":
      return (
        <>
          <path d="M6.5 9V4.5h11V9" />
          <rect x="4" y="9" width="16" height="8" rx="1.5" />
          <path d="M6.5 14.5h11v5h-11z" fill={fillMode} />
        </>
      );
    case "description":
      return (
        <>
          <path d="M6.5 3.5h7l4 4v12a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" />
          <path d="M13.5 3.5v4h4M9 12.5h6M9 16h6" />
        </>
      );
    case "table_chart":
      return (
        <>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
          <path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" />
        </>
      );
    case "calendar":
      return (
        <>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
        </>
      );
    case "notifications":
      return (
        <>
          <path
            d="M6.5 16.5h11l-1.3-2V10a4.2 4.2 0 1 0-8.4 0v4.5l-1.3 2Z"
            fill={fillMode}
          />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </>
      );
    case "repeat":
      return (
        <>
          <path d="M17 2.5L20 5.5 17 8.5" />
          <path d="M4 11V9a3.5 3.5 0 0 1 3.5-3.5H20" />
          <path d="M7 21.5L4 18.5 7 15.5" />
          <path d="M20 13v2a3.5 3.5 0 0 1-3.5 3.5H4" />
        </>
      );
    case "account_balance_wallet":
      return (
        <>
          <rect x="3.5" y="6" width="17" height="13" rx="2" fill={fillMode} />
          <path d="M3.5 9.5h17" />
          <circle
            cx="16.5"
            cy="14"
            r="1.1"
            fill={filled ? "var(--color-alabaster, #FFFFFF)" : "currentColor"}
            stroke="none"
          />
        </>
      );
    case "sun":
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </>
      );
    case "moon":
      return <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />;
    case "monitor":
      return (
        <>
          <rect x="3" y="4.5" width="18" height="12" rx="2" />
          <path d="M8.5 20h7M12 16.5V20" />
        </>
      );
  }
}

export function Icon({
  name,
  size = 20,
  className = "",
  filled = false,
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
      {...rest}
    >
      {renderGlyph(name, filled)}
    </svg>
  );
}

export interface CategoryGlyphProps {
  category: ExpenseCategory;
  size?: number;
  className?: string;
  filled?: boolean;
}

/** The round category mark that leads an expense row. */
export function CategoryAvatar({ category }: { category: ExpenseCategory }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.other;
  return (
    <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${meta.tintClass}`}>
      <CategoryGlyph category={category} size={18} />
    </span>
  );
}

export function CategoryGlyph({
  category,
  size = 20,
  className = "",
  filled = false,
}: CategoryGlyphProps) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.other;
  return (
    <Icon
      name={meta.iconName}
      size={size}
      className={className}
      filled={filled}
    />
  );
}
