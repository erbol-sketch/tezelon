/** Цветовая подпись категорий (фон постера и акцент иконки). */
export const CATEGORY_TINT: Record<string, { surface: string; accent: string }> = {
  services: { surface: "bg-brand-100", accent: "text-brand-700" },
  jobs: { surface: "bg-tint-jobs", accent: "text-tint-jobs-fg" },
  "real-estate": { surface: "bg-[#e8efe9]", accent: "text-ink-700" },
  "buy-and-sell": { surface: "bg-tint-sell", accent: "text-tint-sell-fg" },
  education: { surface: "bg-tint-edu", accent: "text-tint-edu-fg" },
  transport: { surface: "bg-tint-transport", accent: "text-tint-transport-fg" },
  other: { surface: "bg-ink-100", accent: "text-ink-700" },
};

export const tintFor = (slug: string) => CATEGORY_TINT[slug] ?? CATEGORY_TINT.other;

/** Названия категорий для интерфейса: backend отдаёт английские (Services, Jobs…), slug стабилен. */
const CATEGORY_LABEL: Record<string, string> = {
  services: "Услуги",
  jobs: "Работа",
  "real-estate": "Недвижимость",
  "buy-and-sell": "Купля-продажа",
  education: "Обучение",
  transport: "Транспорт",
  other: "Другое",
};

/** Стандартные категории backend (DEFAULT_CATEGORIES) — для статичных ссылок, например в подвале. */
export const DEFAULT_CATEGORY_SLUGS = Object.keys(CATEGORY_LABEL);

export const categoryLabel = (c?: { slug?: string; name?: string } | null) => (c ? (c.slug && CATEGORY_LABEL[c.slug]) || c.name || "" : "");

const ICONS = ["wrench", "briefcase", "home", "tag", "book", "car", "dots"] as const;
export type CategoryIconName = (typeof ICONS)[number];
export const categoryIcon = (icon?: string): CategoryIconName => (ICONS as readonly string[]).includes(icon ?? "") ? (icon as CategoryIconName) : "dots";
