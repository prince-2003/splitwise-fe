import type { IconName } from "@/components/Icon";

export function getGroupIconName(category: string): IconName {
  const c = category.toLowerCase();
  if (["trip", "travel", "vacation"].includes(c)) return "flight";
  if (["rent", "apartment", "house", "home", "stay"].includes(c)) return "home";
  if (["food", "restaurant", "dinner"].includes(c)) return "restaurant";
  if (["groceries"].includes(c)) return "shopping_cart";
  if (["utilities", "bills"].includes(c)) return "bolt";
  if (["entertainment", "movie", "sports", "badminton"].includes(c)) {
    return "movie";
  }
  return "receipt_long";
}
