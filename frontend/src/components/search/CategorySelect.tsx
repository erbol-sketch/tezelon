"use client";

import type { ComponentProps } from "react";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n";
import { categoryName } from "@/i18n/shared";
import { cn } from "@/lib/cn";
import type { Category } from "@/types/domain";

/**
 * Компактный выбор категории внутри поля поиска (справа, через разделитель).
 * Значение — slug категории; "" — все категории. Нативный select: доступен с клавиатуры и на телефоне.
 */
export function CategorySelect({
  categories,
  className,
  ...rest
}: { categories?: Category[] } & Omit<ComponentProps<"select">, "children">) {
  const { t } = useI18n();
  return (
    <span className={cn("relative flex h-full shrink-0 items-center border-l border-ink-200", className)}>
      <select
        aria-label={t("category.one")}
        {...rest}
        className="h-full max-w-[7.5rem] cursor-pointer appearance-none truncate bg-transparent pl-3 pr-8 text-sm font-semibold text-ink-700 focus:outline-none disabled:cursor-default sm:max-w-[12rem]"
      >
        <option value="">{t("category.all")}</option>
        {categories?.map((c) => (
          <option key={c._id} value={c.slug}>
            {categoryName(t, c)}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-2.5 text-ink-400" />
    </span>
  );
}
