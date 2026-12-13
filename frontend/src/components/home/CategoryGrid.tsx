import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";
import { tintFor } from "@/lib/categoryStyle";
import { pluralize } from "@/lib/format";
import { advertisements, categories } from "@/mocks/data";

export function CategoryGrid() {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {categories.map((c) => {
        const tint = tintFor(c.slug);
        const count = advertisements.filter((a) => a.categorySlug === c.slug).length;
        return (
          <li key={c.slug}>
            <Link
              href={`/map?category=${c.slug}`}
              className="flex h-full flex-col gap-3 rounded-card border border-ink-200 bg-surface p-4 shadow-card transition hover:border-brand-200 hover:shadow-lift"
            >
              <span className={cn("grid h-11 w-11 place-items-center rounded-control", tint.surface, tint.accent)}>
                <Icon name={c.icon} size={22} />
              </span>
              <span>
                <span className="block text-sm font-bold text-ink-900">{c.name}</span>
                <span className="text-xs text-ink-500">{pluralize(count, ["объявление", "объявления", "объявлений"])}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
