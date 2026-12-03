import { CATEGORY_META } from "@/utils/categories";
import type { ExpenseCategory } from "@/types";

export function CategoryIcon({
  category,
  size = 15,
}: {
  category: ExpenseCategory;
  size?: number;
}) {
  const { Icon } = CATEGORY_META[category] ?? CATEGORY_META.other;
  return <Icon size={size} strokeWidth={1.75} className="text-[#09090B]" />;
}
