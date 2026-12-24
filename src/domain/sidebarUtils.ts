import type { ExpenseCategory } from "@/domain/types";

export function getInitials(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function mapGroupCategory(category: string): ExpenseCategory {
  const c = category.toLowerCase();
  if (["trip", "travel", "vacation"].includes(c)) return "transport";
  if (["rent", "apartment", "house", "home", "stay"].includes(c)) return "stay";
  if (["food", "restaurant", "dinner"].includes(c)) return "food";
  if (["groceries"].includes(c)) return "groceries";
  if (["utilities", "bills"].includes(c)) return "utilities";
  if (["entertainment", "movie", "sports", "badminton"].includes(c))
    return "entertainment";
  return "other";
}
