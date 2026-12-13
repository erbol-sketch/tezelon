"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { useApiQuery } from "@/hooks/useApiQuery";
import { categoryIcon, categoryLabel } from "@/lib/categoryStyle";
import { getCategories } from "@/services/categories.service";

/** Полоса категорий из GET /categories. Ссылки ведут на карту с фильтром. */
export function CategoryNav() {
  const { data, error } = useApiQuery("categories", getCategories);
  if (error) return null; // навигация вторична: при ошибке не мешаем остальной странице
  return (
    <>
      {data
        ? data.map((c) => (
            <Link
              key={c._id}
              href={`/map?category=${c.slug}`}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-ink-700 transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
            >
              <Icon name={categoryIcon(c.icon)} size={16} className="text-brand-500" /> {categoryLabel(c)}
            </Link>
          ))
        : Array.from({ length: 6 }, (_, i) => <span key={i} className="h-9 w-28 shrink-0 animate-pulse rounded-full bg-ink-100" />)}
    </>
  );
}
