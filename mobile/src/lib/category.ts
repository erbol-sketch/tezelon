import type { IconName } from "@/components/ui";
import type { Category } from "@/types/domain";

/** Русские подписи категорий — те же, что на сайте (frontend/src/lib/categoryStyle.ts): backend отдаёт английские, slug стабилен. */
const LABEL: Record<string, string> = {
  services: "Услуги",
  jobs: "Работа",
  "real-estate": "Недвижимость",
  "buy-and-sell": "Купля-продажа",
  education: "Обучение",
  transport: "Транспорт",
  other: "Другое",
};

/** Имена иконок из backend → Ionicons */
const ICON: Record<string, IconName> = {
  wrench: "construct-outline",
  briefcase: "briefcase-outline",
  home: "home-outline",
  tag: "pricetag-outline",
  book: "book-outline",
  car: "car-outline",
};

export const categoryLabel = (c: Pick<Category, "slug" | "name">) => LABEL[c.slug] ?? c.name;
export const categoryIcon = (c: Pick<Category, "icon">): IconName => ICON[c.icon ?? ""] ?? "ellipsis-horizontal";
