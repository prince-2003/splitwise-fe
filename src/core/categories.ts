import type { ExpenseCategory } from "@/core/types";

export type CategoryIconName =
  | "shopping_cart"
  | "bolt"
  | "restaurant"
  | "directions_car"
  | "bed"
  | "movie"
  | "receipt_long";

const LEDGER_CATEGORY_TINT =
  "bg-light-surface-subtle text-light-on-surface border border-warm-stone";

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; iconName: CategoryIconName; tintClass: string }
> = {
  groceries: {
    label: "Groceries",
    iconName: "shopping_cart",
    tintClass: LEDGER_CATEGORY_TINT,
  },
  utilities: {
    label: "Utilities",
    iconName: "bolt",
    tintClass: LEDGER_CATEGORY_TINT,
  },
  food: {
    label: "Food & Dining",
    iconName: "restaurant",
    tintClass: LEDGER_CATEGORY_TINT,
  },
  transport: {
    label: "Transport",
    iconName: "directions_car",
    tintClass: LEDGER_CATEGORY_TINT,
  },
  stay: {
    label: "Stay & Rent",
    iconName: "bed",
    tintClass: LEDGER_CATEGORY_TINT,
  },
  entertainment: {
    label: "Entertainment",
    iconName: "movie",
    tintClass: LEDGER_CATEGORY_TINT,
  },
  other: {
    label: "Other",
    iconName: "receipt_long",
    tintClass: LEDGER_CATEGORY_TINT,
  },
};

export function inferCategory(description: string): ExpenseCategory {
  const d = description.toLowerCase();
  if (/(grocer|milk|veggie|fruit|blinkit|zepto|instamart|supermarket)/.test(d))
    return "groceries";
  if (/(bill|electric|wifi|internet|water|gas|bescom|recharge|utility)/.test(d))
    return "utilities";
  if (
    /(cab|uber|ola|auto|taxi|flight|train|bus|metro|petrol|fuel|scooter|bike)/.test(
      d
    )
  )
    return "transport";
  if (/(hotel|villa|airbnb|stay|rent|room|hostel|flat)/.test(d)) return "stay";
  if (/(movie|concert|ticket|club|party|game|netflix)/.test(d))
    return "entertainment";
  if (
    /(dinner|lunch|breakfast|food|coffee|biryani|pizza|drink|cafe|meal|restaurant)/.test(
      d
    )
  )
    return "food";
  return "other";
}
