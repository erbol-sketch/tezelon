import type { IconName } from "@/components/ui";
import type { Category } from "@/types/domain";

/** Имена иконок из backend → Ionicons */
const ICON: Record<string, IconName> = {
  wrench: "construct-outline",
  briefcase: "briefcase-outline",
  home: "home-outline",
  tag: "pricetag-outline",
  book: "book-outline",
  car: "car-outline",
};

export const categoryIcon = (c: Pick<Category, "icon">): IconName => ICON[c.icon ?? ""] ?? "ellipsis-horizontal";
