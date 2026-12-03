import {
  ShoppingCart,
  Zap,
  Utensils,
  Car,
  BedDouble,
  Film,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import type { ExpenseCategory } from "@/types";

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; Icon: LucideIcon }
> = {
  groceries: { label: "Groceries", Icon: ShoppingCart },
  utilities: { label: "Utilities", Icon: Zap },
  food: { label: "Food & Dining", Icon: Utensils },
  transport: { label: "Transport", Icon: Car },
  stay: { label: "Stay & Rent", Icon: BedDouble },
  entertainment: { label: "Entertainment", Icon: Film },
  other: { label: "Other", Icon: Receipt },
};
