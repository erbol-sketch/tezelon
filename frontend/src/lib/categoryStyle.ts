/** Цветовая подпись категорий (фон постера и акцент иконки). */
export const CATEGORY_TINT: Record<string, { surface: string; accent: string }> = {
  services: { surface: "bg-brand-100", accent: "text-brand-700" },
  jobs: { surface: "bg-[#e4f4ec]", accent: "text-[#0b6b5c]" },
  "real-estate": { surface: "bg-[#e8efe9]", accent: "text-ink-700" },
  "buy-and-sell": { surface: "bg-signal-100", accent: "text-[#9a6b00]" },
  education: { surface: "bg-[#dff1f7]", accent: "text-[#0b6f8f]" },
  transport: { surface: "bg-[#fde6d6]", accent: "text-[#b5520a]" },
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
