import type { ExpenseCategory } from "@/core/types";

export type CategoryIconName =
  | "shopping_cart"
  | "bolt"
  | "restaurant"
  | "directions_car"
  | "bed"
  | "movie"
  | "receipt_long";

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; iconName: CategoryIconName; tintClass: string }
> = {
  groceries: {
    label: "Groceries",
    iconName: "shopping_cart",
    tintClass: "bg-emerald-tint text-on-emerald-tint",
  },
  utilities: {
    label: "Utilities",
    iconName: "bolt",
    tintClass: "bg-coral-tint text-on-coral-tint",
  },
  food: {
    label: "Food & Dining",
    iconName: "restaurant",
    tintClass: "bg-amber-tint text-on-amber-tint",
  },
  transport: {
    label: "Transport",
    iconName: "directions_car",
    tintClass: "bg-obsidian/10 text-light-on-surface",
  },
  stay: {
    label: "Stay & Rent",
    iconName: "bed",
    tintClass: "bg-light-surface-subtle text-light-on-surface",
  },
  entertainment: {
    label: "Entertainment",
    iconName: "movie",
    tintClass: "bg-amber-tint text-on-amber-tint",
  },
  other: {
    label: "Other",
    iconName: "receipt_long",
    tintClass: "bg-light-surface-subtle text-light-on-surface",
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
